import * as cheerio from 'cheerio'
import { bookMetadataOverrides } from './book-metadata-overrides'
import { downloadCover } from './cover-validation'

// Rate limiting configuration
const BATCH_SIZE = 10
const DELAY_MS = 1000 // 1 second between requests
const MAX_RETRIES = 3
const AMAZON_IMAGE_HOSTS = new Set(['m.media-amazon.com', 'images-na.ssl-images-amazon.com'])

interface BookMetadata {
  title: string
  author: string
  coverUrl?: string
  firstPublishYear?: number
  isbn?: string
  olid?: string // Open Library ID
  subjects?: string[]
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<Response> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
    
    if (response?.status === 429) { // Too Many Requests
      if (retries > 0) {
        const backoffDelay = (MAX_RETRIES - retries + 1) * DELAY_MS
        await sleep(backoffDelay)
        return fetchWithRetry(url, retries - 1)
      }
    }
    
    return response
  } catch (error) {
    if (retries > 0) {
      await sleep(DELAY_MS)
      return fetchWithRetry(url, retries - 1)
    }
    throw error
  }
}

async function extractBookInfo(url: string): Promise<{ asin?: string; title?: string; author?: string }> {
  // Clean URL first - remove Google redirect wrapper
  let cleanUrl = url
  if (url.includes('google.com/url?')) {
    try {
      const urlParams = new URLSearchParams(url.split('?')[1])
      cleanUrl = urlParams.get('q') || urlParams.get('url') || url
    } catch (error) {
      console.error('Error cleaning Google redirect URL:', error)
    }
  }

  // Try to get ASIN from URL
  const asinMatch = cleanUrl.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i) || cleanUrl.match(/\/([B][0-9A-Z]{9})/)
  const asin = asinMatch?.[1]
  
  // Try to extract title from Amazon URL
  let title, author
  try {
    // Look for the title part in Amazon URLs (usually between domain and /dp/)
    const titleMatch = cleanUrl.match(/amazon\.com\/([^\/]+)\/dp\//) || 
                      cleanUrl.match(/amazon\.com\/([^\/\?]+)/)
    
    if (titleMatch && titleMatch[1] && !['gp', 'dp'].includes(titleMatch[1].toLowerCase())) {
      title = titleMatch[1]
        .replace(/-/g, ' ')
        .replace(/ebook|kindle|edition|audiobook|hardcover|paperback/gi, '')
        .replace(/[^a-zA-Z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    }
  } catch (error) {
    console.error('Error extracting title:', error)
  }
  
  return { asin, title, author }
}

async function fetchAmazonProductPage(amazonUrl: string): Promise<cheerio.CheerioAPI | null> {
  try {
    // Filter out video products - they're not books
    if (amazonUrl.includes('/gp/video/') || amazonUrl.includes('/Prime-Video/')) {
      console.log('  ⚠️  Detected video product, skipping...')
      return null
    }

    const response = await fetch(amazonUrl, {
      signal: AbortSignal.timeout(15000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      }
    })

    if (!response.ok) {
      console.log(`  ⚠️  Amazon returned ${response.status}`)
      return null
    }

    return cheerio.load(await response.text())
  } catch {
    return null
  }
}

function scrapeAmazonMetadata($: cheerio.CheerioAPI | null): { title: string; author: string } | null {
  if (!$) return null
  try {
    // Extract title - multiple selectors to try
    let title = $('#productTitle').text().trim() ||
                $('#ebooksProductTitle').text().trim() ||
                $('span[id="productTitle"]').text().trim() ||
                $('h1.product-title').text().trim() ||
                $('meta[name="title"]').attr('content')?.trim() || ''

    // Extract author - multiple selectors to try
    let author = $('.author a').first().text().trim() ||
                 $('#bylineInfo .author a').first().text().trim() ||
                 $('span.author a').first().text().trim() ||
                 $('.contributorNameID').first().text().trim() ||
                 $('a[data-a-target="authorLink"]').first().text().trim() ||
                 $('meta[name="author"]').attr('content')?.trim() || ''

    // Clean up title (remove extra whitespace, newlines)
    title = title.replace(/\s+/g, ' ').trim()

    // Clean up author (remove "by", extra text)
    author = author
      .replace(/^by\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim()

    // Validation
    if (title.length > 200) {
      title = title.substring(0, 200) + '...'
    }
    if (author.length > 100) {
      author = author.substring(0, 100) + '...'
    }

    if (title && author) {
      console.log(`  ✅ Scraped from Amazon: "${title}" by ${author}`)
      return { title, author }
    }

    if (title) {
      console.log(`  ⚠️  Found title but no author: "${title}"`)
      return { title, author: 'Unknown Author' }
    }

    console.log(`  ⚠️  Could not extract metadata from Amazon page`)
    return null
  } catch (error) {
    console.log(`  ❌ Amazon scraping failed:`, error)
    return null
  }
}

function amazonProductCoverUrls($: cheerio.CheerioAPI): string[] {
  const candidates = new Set<string>()
  for (const element of $('#imgBlkFront, #ebooksImgBlkFront, #landingImage').toArray()) {
    const image = $(element)
    const highResolution = image.attr('data-old-hires')
    if (highResolution) candidates.add(highResolution)
    const dynamic = image.attr('data-a-dynamic-image')
    if (dynamic) {
      try {
        const images: unknown = JSON.parse(dynamic)
        if (images && typeof images === 'object' && !Array.isArray(images)) {
          Object.keys(images).forEach(url => candidates.add(url))
        }
      } catch {
        // The normal src is still a candidate if the gallery data is malformed.
      }
    }
    const src = image.attr('src')
    if (src) candidates.add(src)
  }
  return [...candidates].filter(candidate => {
    try {
      const url = new URL(candidate)
      return url.protocol === 'https:' && !url.port && !url.username && !url.password && AMAZON_IMAGE_HOSTS.has(url.hostname)
    } catch {
      return false
    }
  }).slice(0, 5)
}

async function getAmazonBookCover(amazonUrl: string, productPage?: cheerio.CheerioAPI | null): Promise<string | null> {
  try {
    const { asin } = await extractBookInfo(amazonUrl)
    if (!asin) return null

    // Amazon book cover image URLs follow a predictable pattern
    // Try different image sizes and formats
    const imageUrls = [
      `https://images-na.ssl-images-amazon.com/images/P/${asin}.01.L.jpg`,  // Large
      `https://images-na.ssl-images-amazon.com/images/P/${asin}.01.M.jpg`,  // Medium
      `https://m.media-amazon.com/images/P/${asin}.01.L.jpg`,               // Alternative CDN Large
      `https://m.media-amazon.com/images/P/${asin}.01.M.jpg`,               // Alternative CDN Medium
    ]

    const firstUsable = async (urls: string[]): Promise<string | null> => {
      for (const imageUrl of urls) {
        try {
          await downloadCover(imageUrl)
          console.log(`✅ Found Amazon cover: ${imageUrl}`)
          return imageUrl
        } catch {
          continue
        }
      }
      return null
    }

    const direct = await firstUsable(imageUrls)
    if (direct) return direct

    // Older ASIN-based endpoints can return placeholders even when a listing has cover art.
    const page = productPage === undefined ? await fetchAmazonProductPage(`https://www.amazon.com/dp/${asin}`) : productPage
    const listingCover = page ? await firstUsable(amazonProductCoverUrls(page)) : null
    if (listingCover) return listingCover

    console.log(`⚠️ No Amazon cover found for ASIN: ${asin}`)
    return null
  } catch (error) {
    console.error('Error getting Amazon book cover:', error)
    return null
  }
}

async function getBookMetadata(amazonUrl: string): Promise<BookMetadata | null> {
  try {
    const { asin, title } = await extractBookInfo(amazonUrl)
    const reviewed = asin ? bookMetadataOverrides[asin] : undefined
    if (reviewed) return { title: reviewed.title, author: reviewed.author,
      coverUrl: reviewed.coverUrl || await getAmazonBookCover(amazonUrl) || '/covers/default-book.svg', subjects: [] }
    let bookData = null

    // First try by ASIN if available
    if (asin && /^[0-9]{9}[0-9X]$/.test(asin)) {
      const isbnSearchUrl = `https://openlibrary.org/search.json?isbn=${asin}`
      const response = await fetchWithRetry(isbnSearchUrl)
      
      if (response?.ok) {
        const data = await response.json()
        if (data?.docs?.length > 0) {
          bookData = data.docs[0]
        }
      }
    }

    // Then try by exact title if available
    if (!bookData && title) {
      const titleSearchUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&fields=title,author_name,cover_i,first_publish_year,isbn,key,subject`
      const response = await fetchWithRetry(titleSearchUrl)
      
      if (response?.ok) {
        const data = await response.json()
        if (data?.docs?.length > 0) {
          // Try to find an exact title match
          const exactMatch = data.docs.find((doc: { title: string }) => 
            doc.title.toLowerCase() === title.toLowerCase()
          )
          if (exactMatch) {
            bookData = exactMatch
          }
        }
      }
    }

    if (bookData) {
      // Try to get Open Library cover first, then fallback to Amazon
      let coverUrl = bookData.cover_i 
        ? `https://covers.openlibrary.org/b/id/${bookData.cover_i}-L.jpg?default=false`
        : undefined

      if (coverUrl) {
        try { await downloadCover(coverUrl) } catch { coverUrl = undefined }
      }
      // Missing and invalid Open Library covers both fall through to Amazon.
      if (!coverUrl) {
        console.log('  📸 No Open Library cover found, trying Amazon...')
        coverUrl = await getAmazonBookCover(amazonUrl) ?? undefined
      }

      const metadata: BookMetadata = {
        title: bookData.title || 'Unknown Title',
        author: bookData.author_name?.[0] || 'Unknown Author',
        coverUrl: coverUrl || '/covers/default-book.svg',
        firstPublishYear: bookData.first_publish_year,
        isbn: bookData.isbn?.[0],
        olid: bookData.key?.replace('/works/', ''),
        subjects: bookData.subject || []
      }

      // Debug logging
      console.log(`✓ Match found for "${metadata.title}" by ${metadata.author}`)
      console.log(`  Original URL: ${amazonUrl}`)
      if (bookData.subject?.length > 0) {
        console.log(`  Subjects: ${bookData.subject.slice(0, 3).join(', ')}${bookData.subject.length > 3 ? '...' : ''}`)
      }
      
      return metadata
    }

    // No Open Library data found - try scraping Amazon as fallback
    console.warn(`✗ No Open Library metadata found for ${amazonUrl}`)
    console.log('  📸 Attempting Amazon scraping as fallback...')

    // Try to scrape title and author from Amazon page
    const productPage = await fetchAmazonProductPage(amazonUrl)
    const amazonMetadata = scrapeAmazonMetadata(productPage)
    const amazonCover = await getAmazonBookCover(amazonUrl, productPage)

    if (amazonMetadata && amazonMetadata.author !== 'Unknown Author') {
      const fallbackMetadata: BookMetadata = {
        title: amazonMetadata?.title || 'Unknown Title',
        author: amazonMetadata?.author || 'Unknown Author',
        coverUrl: amazonCover || '/covers/default-book.svg',
        subjects: []
      }

      console.log(`✓ Created fallback metadata: "${fallbackMetadata.title}" by ${fallbackMetadata.author}`)
      if (amazonCover) {
        console.log(`  📸 Using Amazon cover: ${amazonCover}`)
      }

      return fallbackMetadata
    }

    console.error(`❌ FAILED: Could not get any metadata for ${amazonUrl}`)
    return null
  } catch (error) {
    console.error('Error fetching book metadata:', error)
    return null
  }
}

async function getBatchBookMetadata(amazonUrls: string[]): Promise<(BookMetadata | null)[]> {
  const results: (BookMetadata | null)[] = []
  let successCount = 0
  let failureCount = 0
  
  for (let i = 0; i < amazonUrls.length; i += BATCH_SIZE) {
    const batch = amazonUrls.slice(i, i + BATCH_SIZE)
    console.log(`\nProcessing batch ${Math.floor(i/BATCH_SIZE) + 1} of ${Math.ceil(amazonUrls.length/BATCH_SIZE)}`)
    
    const batchResults = await Promise.all(
      batch.map(async (url) => {
        console.log(`\nProcessing URL: ${url}`)
        const result = await getBookMetadata(url)
        if (result) {
          successCount++
        } else {
          failureCount++
        }
        await sleep(DELAY_MS)
        return result
      })
    )
    
    results.push(...batchResults)
    
    if (i + BATCH_SIZE < amazonUrls.length) {
      console.log(`\nProgress: ${successCount} found, ${failureCount} not found`)
      await sleep(DELAY_MS * 2)
    }
  }
  
  console.log(`\nFinal results: ${successCount} books found, ${failureCount} not found`)
  return results
}

export { getBookMetadata, getBatchBookMetadata, getAmazonBookCover, type BookMetadata }
