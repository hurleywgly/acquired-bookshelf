import sharp from 'sharp'
import { readFile } from 'fs/promises'
import path from 'path'
import { downloadCover, normalizeCover } from '../cover-validation'
import { hasCoverDimensions } from '../cover-policy'
import { bookMetadataOverrides } from '../book-metadata-overrides'

const originalFetch = global.fetch
afterEach(() => { global.fetch = originalFetch })
const pixel = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

test('rejects the HTTP-200 tracking pixel that caused the blank Seinfeld cover', async () => {
  global.fetch = jest.fn().mockResolvedValue(new Response(pixel, { headers: { 'content-type': 'image/jpeg' } }))
  await expect(downloadCover('https://example.com/cover.jpg')).rejects.toThrow('Invalid cover dimensions: 1x1')
  expect(hasCoverDimensions(1, 1)).toBe(false)
  expect(hasCoverDimensions(0, 0)).toBe(false)
  expect(hasCoverDimensions(300, 450)).toBe(true)
})

test('rejects HTML, failed responses and truncated image bytes', async () => {
  await expect(normalizeCover(Buffer.from('<html>Not a cover</html>'))).rejects.toThrow()
  global.fetch = jest.fn().mockResolvedValue(new Response('Not found', { status: 404 }))
  await expect(downloadCover('https://example.com/cover.jpg')).rejects.toThrow('404')
  const jpeg = await sharp({ create: { width: 200, height: 300, channels: 3, background: '#126345' } }).jpeg().toBuffer()
  await expect(normalizeCover(jpeg.subarray(0, 300))).rejects.toThrow()
})

test('normalizes valid non-JPEG images to match the R2 .jpg key and MIME type', async () => {
  const png = await sharp({ create: { width: 200, height: 300, channels: 3, background: '#126345' } }).png().toBuffer()
  const jpeg = await normalizeCover(png)
  expect(await sharp(jpeg).metadata()).toMatchObject({ format: 'jpeg', width: 200, height: 300 })
})

test.each([
  ['B007Z96F9E', 292, 450],
  ['8776922391', 262, 400],
  ['1464234418', 392, 500],
])('reviewed artwork for %s is bundled and decodable', async (asin, width, height) => {
  const override = bookMetadataOverrides[asin]
  const books = JSON.parse(await readFile(path.join(process.cwd(), 'public/data/books.json'), 'utf8'))
  expect(books.find((b: { id: string }) => b.id === asin).coverUrl).toBe(override.coverUrl)
  const buffer = await readFile(path.join(process.cwd(), 'public', override.coverUrl!))
  expect(await sharp(await normalizeCover(buffer)).metadata()).toMatchObject({ width, height })
  await expect(readFile(path.join(process.cwd(), 'public/covers/default-book.svg'))).resolves.toBeDefined()
})
