import { randomUUID } from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import sharp from 'sharp'

export function createImageUploadHandler({ putObject, env = process.env } = {}) {
  return async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({ error: 'Select a JPEG, PNG, or WebP image.' })
    }

    let image
    try {
      const source = sharp(req.body, { limitInputPixels: 40000000, failOn: 'warning' })
      const metadata = await source.metadata()
      if (!['jpeg', 'png', 'webp'].includes(metadata.format) || metadata.pages > 1) {
        return res.status(400).json({ error: 'Only single-frame JPEG, PNG, and WebP images are supported.' })
      }
      image = await source.rotate().webp().toBuffer()
    } catch {
      return res.status(400).json({ error: 'The image is invalid or exceeds the supported dimensions.' })
    }

    const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env
    const publicBase = env.IMAGE_PUBLIC_BASE_URL || 'https://images.renaissancegame.com'
    try {
      if (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
        throw new Error('R2 upload configuration is incomplete')
      }
      for (const value of [R2_ENDPOINT, publicBase]) {
        const url = new URL(value)
        if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
          throw new Error('R2 endpoint and image public URL must be HTTPS origins')
        }
      }
      const key = `uploads/${randomUUID()}.webp`
      const command = new PutObjectCommand({
        Bucket: R2_BUCKET, Key: key, Body: image, ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
      })
      if (putObject) {
        await putObject(command)
      } else {
        const client = new S3Client({
          region: 'auto', endpoint: R2_ENDPOINT,
          credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
          requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
        })
        await client.send(command)
      }
      return res.status(201).json({ url: `${publicBase.replace(/\/$/, '')}/${key}` })
    } catch (error) {
      console.error('Image upload failed:', error)
      return res.status(500).json({ error: 'Image upload failed. Please try again or contact an administrator.' })
    }
  }
}

export const uploadImage = createImageUploadHandler()
