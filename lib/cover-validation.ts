import sharp from 'sharp'
import { hasCoverDimensions } from './cover-policy'

// Decode the actual bytes: HTTP 200 and image/* also describe CDN tracking pixels.
export async function normalizeCover(buffer: Buffer): Promise<Buffer> {
  const image = sharp(buffer, { limitInputPixels: 40_000_000, failOn: 'warning' })
  const metadata = await image.metadata()
  if (!hasCoverDimensions(metadata.width || 0, metadata.height || 0)) {
    throw new Error(`Invalid cover dimensions: ${metadata.width}x${metadata.height}`)
  }
  return image.flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer()
}

export async function downloadCover(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`Cover download failed: ${response.status}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  return normalizeCover(buffer)
}
