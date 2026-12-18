import { S3Client } from '@aws-sdk/client-s3'

export function createR2Storage(env = process.env) {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env
  const publicBase = env.IMAGE_PUBLIC_BASE_URL || 'https://images.renaissancegame.com'
  if (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error('R2 configuration is incomplete')
  }
  for (const value of [R2_ENDPOINT, publicBase]) {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('R2 endpoint and image public URL must be HTTPS origins')
    }
  }
  return {
    bucket: R2_BUCKET,
    publicBase: publicBase.replace(/\/$/, ''),
    client: new S3Client({
      region: 'auto', endpoint: R2_ENDPOINT,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    }),
  }
}
