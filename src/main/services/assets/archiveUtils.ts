import crypto from 'crypto'
import fs from 'fs'
export { buildTarBuffer, createTarBrotliFromDir } from './buildTarArchive'
export { extractTarBufferSafely, extractTarBrotliSafely } from './extractTarArchive'

/**
 * Computes the SHA-256 hex digest of a file on disk.
 */
export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export { sanitizeArchiveEntryPath } from './tarEntryPath'
