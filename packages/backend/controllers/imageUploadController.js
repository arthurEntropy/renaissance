import { randomUUID } from 'node:crypto'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { createR2Storage } from '../utils/r2Storage.js'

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

    try {
      const { bucket, publicBase, client } = createR2Storage(env)
      const key = `uploads/${randomUUID()}.webp`
      const command = new PutObjectCommand({
        Bucket: bucket, Key: key, Body: image, ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
      })
      if (putObject) {
        await putObject(command)
      } else {
        await client.send(command)
      }
      return res.status(201).json({ url: `${publicBase}/${key}` })
    } catch (error) {
      console.error('Image upload failed:', error)
      return res.status(500).json({ error: 'Image upload failed. Please try again or contact an administrator.' })
    }
  }
}

export const uploadImage = createImageUploadHandler()
