import fs from 'fs'
import path from 'path'
import { promisify } from 'util'
import zlib from 'zlib'
import { sanitizeArchiveEntryPath } from './tarEntryPath'

const brotliDecompressAsync = promisify(zlib.brotliDecompress)

/**
 * Parses and extracts a raw TAR buffer safely into targetDir, memoizing parent `mkdir` calls.
 */
export async function extractTarBufferSafely(
  tarBuffer: Buffer,
  targetDir: string,
  concurrency = 1
): Promise<{ fileCount: number; bytesExtracted: number }> {
  await fs.promises.mkdir(targetDir, { recursive: true })

  const dirPromises = new Map<string, Promise<unknown>>([[targetDir, Promise.resolve()]])
  const ensureDir = (dir: string): Promise<unknown> => {
    let existing = dirPromises.get(dir)
    if (!existing) {
      existing = fs.promises.mkdir(dir, { recursive: true })
      dirPromises.set(dir, existing)
    }
    return existing
  }

  let offset = 0
  let pendingLongLinkName: string | null = null
  let fileCount = 0
  let bytesExtracted = 0
  let sawEofZeroBlock = false
  const pendingWrites: Promise<void>[] = []
  let writeError: unknown

  try {
    while (offset + 512 <= tarBuffer.length) {
      const header = tarBuffer.subarray(offset, offset + 512)

      let isZero = true
      for (let i = 0; i < 512; i++) {
        if (header[i] !== 0) {
          isZero = false
          break
        }
      }
      if (isZero) {
        sawEofZeroBlock = true
        break
      }

      const sizeStr = header.toString('utf8', 124, 136).replace(/\0.*$/, '').trim()
      if (!/^[0-7]*$/.test(sizeStr)) {
        throw new Error(`Corrupted TAR archive: invalid octal size "${sizeStr}"`)
      }
      const size = sizeStr ? parseInt(sizeStr, 8) : 0
      if (!Number.isSafeInteger(size) || size < 0) {
        throw new Error(`Corrupted TAR archive: out-of-range size "${sizeStr}"`)
      }
      const typeFlag = String.fromCharCode(header[156] || 48)
      if (typeFlag !== '0' && typeFlag !== '5' && typeFlag !== 'L') {
        throw new Error(`Unsupported TAR entry type "${typeFlag}"`)
      }

      let entryName: string
      if (pendingLongLinkName) {
        entryName = pendingLongLinkName
        pendingLongLinkName = null
      } else {
        let nullIdx = 0
        while (nullIdx < 100 && header[nullIdx] !== 0) nullIdx++
        entryName = header.toString('utf8', 0, nullIdx)
      }

      offset += 512
      const blockCount = Math.ceil(size / 512)
      const dataEnd = offset + size
      const nextOffset = offset + blockCount * 512

      if (dataEnd > tarBuffer.length) {
        throw new Error(`Corrupted TAR archive: entry "${entryName}" extends beyond buffer`)
      }

      if (typeFlag === 'L') {
        const longNameBuf = tarBuffer.subarray(offset, dataEnd)
        let endIdx = 0
        while (endIdx < longNameBuf.length && longNameBuf[endIdx] !== 0) endIdx++
        pendingLongLinkName = longNameBuf.toString('utf8', 0, endIdx)
        offset = nextOffset
        continue
      }

      if (typeFlag === '5' || entryName.endsWith('/')) {
        const safeRel = sanitizeArchiveEntryPath(entryName)
        await ensureDir(path.join(targetDir, safeRel.replace(/\//g, path.sep)))
        offset = nextOffset
        continue
      }

      const safeRel = sanitizeArchiveEntryPath(entryName)
      const destPath = path.join(targetDir, safeRel.replace(/\//g, path.sep))
      const fileData = tarBuffer.subarray(offset, dataEnd)

      pendingWrites.push(
        ensureDir(path.dirname(destPath))
          .then(() => fs.promises.writeFile(destPath, fileData))
          .catch((error) => {
            writeError ??= error
          })
      )
      if (pendingWrites.length >= concurrency) {
        await pendingWrites.shift()
        if (writeError) break
      }

      fileCount++
      bytesExtracted += fileData.length
      offset = nextOffset
    }

    if (!writeError && !sawEofZeroBlock && offset < tarBuffer.length) {
      throw new Error('Corrupted TAR archive: truncated trailing header')
    }
  } finally {
    await Promise.allSettled(pendingWrites)
  }

  if (writeError) throw writeError

  return { fileCount, bytesExtracted }
}

/**
 * Safely extracts a `.tar.br` archive to targetDir with path traversal checks.
 */
export async function extractTarBrotliSafely(
  tarBrPath: string,
  targetDir: string,
  concurrency = 1
): Promise<{ fileCount: number; bytesExtracted: number }> {
  const compressed = await fs.promises.readFile(tarBrPath)
  const tarBuffer = await brotliDecompressAsync(compressed, { maxOutputLength: 512 * 1024 * 1024 })
  return extractTarBufferSafely(tarBuffer, targetDir, concurrency)
}
