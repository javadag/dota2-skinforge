import fs from 'fs'
import path from 'path'
import type { UpdateDownloadProgress, DownloadUpdateResult } from '../../../shared/ipc/updatePayloads.types'
import { getUpdatesDir } from '../app/appPaths'
import { streamDownloadAndHash } from './streamUpdateDownload'
import { isTrustedRemoteUrl } from './trustedUpdateFetch'
import { SHA256_HEX, validateUpdateInstallPath, verifiedDownload, verifiedReleaseAssets } from './updateVerification'

export interface DownloadUpdateOptions {
  updatesDir?: string
  /** Test-only escape hatch allowing `http://127.0.0.1` mock servers. Never enabled in production. */
  allowLoopbackHttp?: boolean
  /** Require the URL and SHA-256 to match an asset discovered by `checkForUpdates()` in the main process. */
  requireVerifiedRelease?: boolean
}

export async function downloadUpdate(
  assetDownloadUrl: string,
  filename: string,
  onProgress?: (progress: UpdateDownloadProgress) => void,
  expectedSha256?: string,
  options?: DownloadUpdateOptions
): Promise<DownloadUpdateResult> {
  try {
    let resolvedSha = expectedSha256?.trim().toLowerCase()
    if (options?.requireVerifiedRelease) {
      const pinned = verifiedReleaseAssets.get(assetDownloadUrl)
      if (!pinned) {
        return { ok: false, error: 'Security violation: update asset was not verified by the latest release check.' }
      }
      if (resolvedSha && resolvedSha !== pinned.sha256) {
        return { ok: false, error: 'Security violation: update checksum mismatch with verified release.' }
      }
      resolvedSha = pinned.sha256
    }

    if (!resolvedSha || !SHA256_HEX.test(resolvedSha)) {
      return { ok: false, error: 'Integrity check failed: missing release SHA-256 checksum.' }
    }
    if (!isTrustedRemoteUrl(assetDownloadUrl, true, options?.allowLoopbackHttp)) {
      return { ok: false, error: 'Security violation: untrusted update download URL.' }
    }

    const updatesDir = getUpdatesDir(options?.updatesDir)
    const destPath = path.join(updatesDir, path.basename(filename))
    if (!validateUpdateInstallPath(destPath, updatesDir)) {
      return { ok: false, error: 'Security violation: invalid update filename.' }
    }

    fs.mkdirSync(updatesDir, { recursive: true })
    if (fs.existsSync(destPath)) {
      try {
        fs.unlinkSync(destPath)
      } catch {}
    }

    const actualSha = await streamDownloadAndHash(assetDownloadUrl, destPath, onProgress, options?.allowLoopbackHttp)
    if (actualSha !== resolvedSha) {
      try {
        fs.unlinkSync(destPath)
      } catch {}
      return {
        ok: false,
        error: `Integrity check failed: SHA-256 mismatch (expected ${resolvedSha.slice(0, 8)}..., got ${actualSha.slice(0, 8)}...). Download discarded.`
      }
    }

    verifiedDownload.latest = { filePath: path.resolve(destPath), sha256: actualSha }
    return { ok: true, filePath: destPath, sha256: actualSha }
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
