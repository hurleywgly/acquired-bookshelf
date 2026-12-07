import sharp from 'sharp'
import { R2Uploader } from '../r2-uploader'

const send = jest.fn()
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({ send: (...args: unknown[]) => send(...args) })),
  PutObjectCommand: jest.fn().mockImplementation(input => ({ kind: 'put', input })),
  HeadObjectCommand: jest.fn().mockImplementation(input => ({ kind: 'head', input })),
}))
const originalFetch = global.fetch
let valid: Buffer
const pixel = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
beforeAll(async () => { valid = await sharp({ create: { width: 200, height: 300, channels: 3, background: '#126345' } }).png().toBuffer() })
beforeEach(() => { send.mockReset(); send.mockResolvedValue({}) })
afterEach(() => { global.fetch = originalFetch })
const uploader = () => new R2Uploader({ accountId: 'test', accessKeyId: 'test', secretAccessKey: 'test', bucketName: 'test', publicUrl: 'https://covers.example' })

test('rejects pixels before PutObject even for direct upload callers', async () => {
  await expect(uploader().uploadFile('covers/test.jpg', pixel)).rejects.toThrow('1x1')
  expect(send).not.toHaveBeenCalled()
})

test('replaces a poisoned existing object instead of trusting HEAD existence', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce(new Response(pixel)).mockResolvedValueOnce(new Response(valid))
  await expect(uploader().downloadAndUpload('https://source.example/image.png', 'test')).resolves.toBe('https://covers.example/covers/test.jpg')
  const put = send.mock.calls.find(([command]) => command.kind === 'put')[0]
  expect(put.input.ContentType).toBe('image/jpeg')
  expect(await sharp(put.input.Body).metadata()).toMatchObject({ format: 'jpeg', width: 200, height: 300 })
})

test('does not write when both the stored object and source are placeholders', async () => {
  global.fetch = jest.fn().mockImplementation(async () => new Response(pixel))
  await expect(uploader().downloadAndUpload('https://source.example/image.jpg', 'test')).resolves.toBeNull()
  expect(send.mock.calls.some(([command]) => command.kind === 'put')).toBe(false)
})

test('reuses a valid stored cover without downloading its source or writing', async () => {
  global.fetch = jest.fn().mockResolvedValue(new Response(valid))
  await expect(uploader().downloadAndUpload('https://source.example/image.jpg', 'test')).resolves.toBe('https://covers.example/covers/test.jpg')
  expect(global.fetch).toHaveBeenCalledTimes(1)
  expect(send.mock.calls.some(([command]) => command.kind === 'put')).toBe(false)
})
