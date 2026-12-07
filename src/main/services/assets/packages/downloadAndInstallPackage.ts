import type { AssetPackageEntry } from '../../../../shared/assets/packageManifest'
import { storedProxyUrl } from '../../app/settingsService'
import { downloadPackageAttempt } from './downloadPackageAttempt'
import { formatDownloadError, getDefaultFetch, NonRetryableDownloadError } from './packageDownloadNetwork'
import { CancelledError, isCancelledError, throwIfAborted } from '../../pipeline/cancelError'

export interface DownloadProgress {
  group: string
  percent: number
  bytesReceived: number
  totalBytes: number
  message: string
}

export type ProgressCallback = (progress: DownloadProgress) => void

const MAX_DOWNLOAD_ATTEMPTS = 3
const RETRY_BASE_DELAY_MS = 500

const inFlightDownloads = new Map<string, Promise<string>>()

/**
 * Downloads, verifies, and safely unpacks an asset package into the local cache directory.
 * Deduplicates concurrent downloads for the same group.
 */
function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms))
  if (signal.aborted) return Promise.reject(new CancelledError())
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(new CancelledError())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export async function downloadAndInstallPackage(
  group: string,
  entry: AssetPackageEntry,
  onProgress?: ProgressCallback,
  fetchImpl = getDefaultFetch(),
  signal?: AbortSignal
): Promise<string> {
  throwIfAborted(signal)
  const existing = inFlightDownloads.get(group)
  if (existing) return existing
  const promise = (async () => {
    let lastErr: unknown
    for (let attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt++) {
      throwIfAborted(signal)
      try {
        return await downloadPackageAttempt(group, entry, onProgress, fetchImpl, signal)
      } catch (err) {
        lastErr = err
        if (isCancelledError(err) || signal?.aborted) throw err
        if (err instanceof NonRetryableDownloadError || attempt === MAX_DOWNLOAD_ATTEMPTS) {
          throw err instanceof NonRetryableDownloadError
            ? err
            : new Error(formatDownloadError(group, err, { hasProxy: Boolean(storedProxyUrl()) }), { cause: err })
        }
        const delayMs = RETRY_BASE_DELAY_MS * attempt
        onProgress?.({
          group,
          percent: 0,
          bytesReceived: 0,
          totalBytes: entry.size,
          message: `Retrying ${group} download (${attempt}/${MAX_DOWNLOAD_ATTEMPTS - 1})...`
        })
        await sleepWithAbort(delayMs, signal)
      }
    }
    throw lastErr
  })().finally(() => {
    inFlightDownloads.delete(group)
  })
  inFlightDownloads.set(group, promise)
  return promise
}
