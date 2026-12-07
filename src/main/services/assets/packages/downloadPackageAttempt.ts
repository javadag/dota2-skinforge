import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { APP_CONFIG } from '../../../../shared/constants/appConfig'
import { ASSET_PACKAGE_BASE_PATH, type AssetPackageEntry } from '../../../../shared/assets/packageManifest'
import { getAssetCacheDir } from '../../app/appPaths'
import { installVerifiedPackage } from './installVerifiedPackage'
import type { ProgressCallback } from './downloadAndInstallPackage'
import { NonRetryableDownloadError } from './packageDownloadNetwork'
import { CancelledError, throwIfAborted } from '../../pipeline/cancelError'

const SHA256_HEX = /^[a-f0-9]{64}$/i
const DOWNLOAD_IDLE_TIMEOUT_MS = 30_000

async function closeStream(stream: fs.WriteStream): Promise<void> {
  if (stream.closed) return
  await new Promise<void>((resolve) => {
    stream.once('close', resolve)
    stream.destroy()
  })
}

export async function downloadPackageAttempt(
  group: string,
  entry: AssetPackageEntry,
  onProgress?: ProgressCallback,
  fetchImpl = fetch,
  signal?: AbortSignal
): Promise<string> {
  throwIfAborted(signal)
  if (!entry.sha256 || !SHA256_HEX.test(entry.sha256.trim())) {
    throw new NonRetryableDownloadError(`Integrity check failed for package "${group}": missing valid SHA-256 checksum.`)
  }
  const expectedSha = entry.sha256.trim().toLowerCase()

  const cacheBase = getAssetCacheDir()
  const stagingDir = path.join(cacheBase, '.staging')
  const finalGroupDir = path.join(cacheBase, group)

  await fs.promises.mkdir(stagingDir, { recursive: true })

  const tempId = crypto.randomUUID()
  const tempPkgPath = path.join(stagingDir, `${group}-${tempId}.tar.br`)
  const tempExtractDir = path.join(stagingDir, `${group}-${tempId}`)

  const packageUrl = `${APP_CONFIG.cdnUrl}/${ASSET_PACKAGE_BASE_PATH}/${entry.file}`

  const controller = new AbortController()
  const onExternalAbort = () => controller.abort(new CancelledError())
  signal?.addEventListener('abort', onExternalAbort, { once: true })
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      controller.abort(new Error(`Download timed out for package "${group}".`))
    }, DOWNLOAD_IDLE_TIMEOUT_MS)
  }

  let fileStream: fs.WriteStream | null = null
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null

  try {
    onProgress?.({
      group,
      percent: 0,
      bytesReceived: 0,
      totalBytes: entry.size,
      message: `Downloading ${group} assets...`
    })

    // 1. Download package archive with idle timeout & backpressure handling
    resetIdleTimer()
    const res = await fetchImpl(packageUrl, { signal: controller.signal })
    if (!res.ok || !res.body) {
      const err = new Error(`Failed to download package "${group}" from CDN (HTTP ${res.status}): ${packageUrl}`)
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        throw new NonRetryableDownloadError(err.message)
      }
      throw err
    }

    const totalBytes = Number(res.headers.get('content-length')) || entry.size
    let receivedBytes = 0

    fileStream = fs.createWriteStream(tempPkgPath)
    let streamError: Error | null = null
    fileStream.on('error', (err) => {
      streamError = err
    })
    const hasher = crypto.createHash('sha256')

    reader = res.body.getReader()
    while (true) {
      resetIdleTimer()
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      if (streamError) throw streamError

      if (!fileStream.write(value)) {
        const activeStream = fileStream
        await new Promise<void>((resolve, reject) => {
          const onDrain = () => {
            activeStream.off('error', onErr)
            resolve()
          }
          const onErr = (err: Error) => {
            activeStream.off('drain', onDrain)
            reject(err)
          }
          activeStream.once('drain', onDrain)
          activeStream.once('error', onErr)
        })
      }
      hasher.update(value)
      receivedBytes += value.length
      const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0
      onProgress?.({
        group,
        percent,
        bytesReceived: receivedBytes,
        totalBytes,
        message: `Downloading ${group} assets (${percent}%)...`
      })
    }

    if (idleTimer) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
    if (streamError) throw streamError

    const activeStream = fileStream
    await new Promise<void>((resolve, reject) => {
      activeStream.once('error', reject)
      activeStream.end(() => {
        activeStream.off('error', reject)
        resolve()
      })
    })
    fileStream = null
    reader = null

    // 2. Verify SHA-256 integrity
    const actualSha = hasher.digest('hex').toLowerCase()
    if (actualSha !== expectedSha) {
      throw new NonRetryableDownloadError(`Integrity check failed for package "${group}". Expected ${expectedSha}, got ${actualSha}`)
    }

    // 3. Safe extraction
    onProgress?.({
      group,
      percent: 100,
      bytesReceived: receivedBytes,
      totalBytes,
      message: `Extracting ${group} assets...`
    })

    return await installVerifiedPackage(
      group,
      entry,
      expectedSha,
      tempPkgPath,
      tempExtractDir,
      finalGroupDir,
      path.join(stagingDir, `${group}-old-${tempId}`)
    )
  } catch (err) {
    if (signal?.aborted) throw new CancelledError()
    throw err
  } finally {
    signal?.removeEventListener('abort', onExternalAbort)
    if (idleTimer) clearTimeout(idleTimer)
    if (reader) await reader.cancel().catch(() => {})
    if (fileStream) await closeStream(fileStream)
    if (fs.existsSync(tempPkgPath)) {
      fs.promises.unlink(tempPkgPath).catch(() => {})
    }
    if (fs.existsSync(tempExtractDir)) {
      fs.promises.rm(tempExtractDir, { recursive: true, force: true }).catch(() => {})
    }
  }
}
