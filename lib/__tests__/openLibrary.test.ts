import { getBookMetadata, getBatchBookMetadata } from '../openLibrary'
import sharp from 'sharp'
let cover: Buffer
beforeAll(async () => { cover = await sharp({ create: { width: 200, height: 300, channels: 3, background: '#126345' } }).jpeg().toBuffer() })
const originalFetch = global.fetch
beforeEach(() => { jest.clearAllMocks() })
afterEach(() => { global.fetch = originalFetch; jest.useRealTimers() })
const found = { title: 'Zero to One', author_name: ['Peter Thiel'], cover_i: 123456, isbn: ['0804139296'] }
const response = (docs: unknown[]) => ({ ok: true, status: 200, json: async () => ({docs}), arrayBuffer: async () => cover })
test('uses exact ISBN lookup for a product URL', async () => {
  global.fetch = jest.fn().mockResolvedValue(response([found]))
  expect(await getBookMetadata('https://www.amazon.com/dp/0804139296')).toMatchObject({ title: 'Zero to One', author: 'Peter Thiel' })
  expect(global.fetch).toHaveBeenCalledWith('https://openlibrary.org/search.json?isbn=0804139296', expect.any(Object))
})
test('retries rate limits without switching to fuzzy search', async () => {
  jest.useFakeTimers()
  global.fetch = jest.fn().mockResolvedValueOnce({ok:false,status:429}).mockResolvedValue(response([found]))
  const pending = getBookMetadata('https://www.amazon.com/dp/0804139296')
  await jest.runAllTimersAsync()
  expect(await pending).toMatchObject({title:'Zero to One'})
  expect((global.fetch as jest.Mock).mock.calls.filter(([url]) => String(url).includes('search.json'))).toHaveLength(2)
})
test('rejects unrelated general matches and cover-only products', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.startsWith('https://www.amazon.com')
    ? {ok:true,status:200,text:async()=>'<html>Robot check</html>'}
    : {ok:true,status:200,headers:{get:()=> 'image/jpeg'},json:async()=>({docs:[found]})})
  expect(await getBookMetadata('https://www.amazon.com/dp/B018BZ3SCM')).toBeNull()
  expect((global.fetch as jest.Mock).mock.calls.some(([url]) => String(url).includes('search.json?q='))).toBe(false)
})
test('batch keeps null entries aligned with their original URL', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.includes('0804139296') || url.includes('covers.openlibrary.org')
    ? response([found]) : {ok:false,status:404})
  const pending = getBatchBookMetadata(['https://www.amazon.com/dp/0804139296','https://www.amazon.com/dp/B018BZ3SCM','https://www.amazon.com/dp/0804139296'])
  expect((await pending).map(x=>x?.title ?? null)).toEqual(['Zero to One', null, 'Zero to One'])
  expect(await getBatchBookMetadata([])).toEqual([])
})
test('rejects HTTP-200 placeholder covers and falls through to a real Amazon image', async () => {
  const pixel = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.includes('search.json') ? response([found]) :
    { ok: true, status: 200, arrayBuffer: async () => url.includes('.01.M.jpg') ? cover : pixel })
  expect(await getBookMetadata('https://www.amazon.com/dp/0804139296')).toMatchObject({
    coverUrl: 'https://images-na.ssl-images-amazon.com/images/P/0804139296.01.M.jpg'
  })
  expect(global.fetch).toHaveBeenCalledWith('https://covers.openlibrary.org/b/id/123456-L.jpg?default=false', expect.any(Object))
})
test('returns a real bundled fallback when no source has usable artwork', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.includes('search.json') ? response([found]) : { ok: false, status: 404 })
  expect(await getBookMetadata('https://www.amazon.com/dp/0804139296')).toMatchObject({ coverUrl: '/covers/default-book.svg' })
})

test('uses a verified listing image when Open Library and the legacy Amazon URLs lack artwork', async () => {
  const listing = 'https://www.amazon.com/dp/0804139296'
  const artwork = 'https://m.media-amazon.com/images/I/book-cover.jpg'
  const offsite = 'https://example.com/other.jpg'
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.includes('search.json')) return response([found])
    if (url === listing) return new Response(
      `<img id="imgBlkFront" data-old-hires="${offsite}" data-a-dynamic-image='{"${artwork}":[200,300]}'>`
    )
    if (url === artwork) return new Response(new Uint8Array(cover))
    return new Response(null, { status: 404 })
  })

  expect(await getBookMetadata(listing)).toMatchObject({ coverUrl: artwork })
  expect(global.fetch).not.toHaveBeenCalledWith(offsite, expect.anything())
})

test.each(['8776922391', '1464234418'])('uses the reviewed LEGO cover for ASIN %s without external lookups', async asin => {
  global.fetch = jest.fn()
  expect(await getBookMetadata(`https://www.amazon.com/dp/${asin}`)).toMatchObject({
    coverUrl: expect.stringMatching(/^\/covers\/.*\.jpg$/)
  })
  expect(global.fetch).not.toHaveBeenCalled()
})
