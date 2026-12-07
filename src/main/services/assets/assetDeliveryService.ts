/**
 * Asset Delivery Service
 *
 * Provides transparent, local-first access to cosmetic asset packages.
 *
 * Resolution Order:
 * 1. Explicit local developer override (process.env.SKINFORGE_ASSET_SOURCE).
 * 2. Cached packages in user data folder (`<userData>/assets/cosmetic-assets/<group>`).
 * 3. Automatic download and extraction from Cloudflare R2 on demand with SHA-256 verification.
 */

import { downloadAndInstallPackage } from './packages/downloadAndInstallPackage'
import { getDefaultFetch } from './packages/packageDownloadNetwork'
import { fetchPackageManifest, isPackageReadyLocally } from './packages/packageManifest'
import { throwIfAborted } from '../pipeline/cancelError'

export { getAssetCacheDir } from '../app/appPaths'
export { downloadAndInstallPackage, type DownloadProgress, type ProgressCallback } from './packages/downloadAndInstallPackage'
export { formatDownloadError } from './packages/packageDownloadNetwork'
export { fetchPackageManifest, getBundledPackageManifest, isPackageReadyLocally } from './packages/packageManifest'

export async function ensurePackagesForGroups(
  groups: Iterable<string>,
  onProgress?: (message: string) => void,
  fetchImpl = getDefaultFetch(),
  signal?: AbortSignal
): Promise<void> {
  throwIfAborted(signal)
  const neededGroups = new Set(['_global', ...groups])
  const packageManifest = await fetchPackageManifest()

  for (const group of neededGroups) {
    throwIfAborted(signal)
    const packageEntry = packageManifest.packages[group]

    // If package is already ready locally, skip
    if (isPackageReadyLocally(group, packageEntry)) {
      continue
    }

    if (!packageEntry) {
      // No R2 package entry exists for this group; rely on whatever local files exist
      continue
    }

    // Check dependencies first
    if (packageEntry.dependencies) {
      for (const dep of packageEntry.dependencies) {
        throwIfAborted(signal)
        if (!isPackageReadyLocally(dep, packageManifest.packages[dep])) {
          const depEntry = packageManifest.packages[dep]
          if (depEntry) {
            onProgress?.(`Preparing base assets (${dep})...`)
            await downloadAndInstallPackage(
              dep,
              depEntry,
              (p) => onProgress?.(`${p.message} (${(p.bytesReceived / (1024 * 1024)).toFixed(1)} MB)`),
              fetchImpl,
              signal
            )
          }
        }
      }
    }

    throwIfAborted(signal)
    onProgress?.(`Downloading ${group} assets...`)
    await downloadAndInstallPackage(
      group,
      packageEntry,
      (p) => onProgress?.(`${p.message} (${(p.bytesReceived / (1024 * 1024)).toFixed(1)} MB)`),
      fetchImpl,
      signal
    )
  }
}
