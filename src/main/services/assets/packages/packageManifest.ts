import fs from 'fs'
import path from 'path'
import type { AssetPackageEntry, AssetPackageManifest } from '../../../../shared/assets/packageManifest'
import { getAppRoot, getAssetCacheDir, getDataPath } from '../../app/appPaths'

export function getBundledPackageManifest(): AssetPackageManifest {
  try {
    const manifestFile = getDataPath('cosmetic-packages.json')
    if (fs.existsSync(manifestFile)) {
      return JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as AssetPackageManifest
    }
  } catch {
    // Return empty fallback
  }
  return { version: 2, generatedAt: '', packages: {} }
}

/**
 * Returns the bundled cosmetic package manifest without hitting the legacy remote `packages.json`.
 */
export async function fetchPackageManifest(): Promise<AssetPackageManifest> {
  return getBundledPackageManifest()
}

/**
 * Checks whether a package's extracted files exist locally and match the expected version/integrity.
 */
export function isPackageReadyLocally(group: string, expectedEntry?: AssetPackageEntry): boolean {
  // 1. Check explicit local developer override directory
  const envSource = process.env.SKINFORGE_ASSET_SOURCE?.trim()
  if (envSource && fs.existsSync(path.join(path.resolve(getAppRoot(), envSource), group))) {
    return true
  }

  // 2. Check user cache directory
  const groupDir = path.join(getAssetCacheDir(), group)
  if (!fs.existsSync(groupDir)) return false

  const stateFile = path.join(groupDir, '.package_state.json')
  if (fs.existsSync(stateFile)) {
    try {
      const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
      if (!expectedEntry) return true
      if (state.sha256 === expectedEntry.sha256) return true
    } catch {
      // Re-download if corrupted state
      return false
    }
  } else if (!expectedEntry) {
    // Has files in folder
    const files = fs.readdirSync(groupDir)
    return files.length > 0
  }

  return false
}
