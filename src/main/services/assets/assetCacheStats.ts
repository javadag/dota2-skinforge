import fs from 'fs'
import path from 'path'
import type { IconCacheStats } from '../../../shared/ipc/payloads.types'
import { getAssetCacheDir } from '../app/appPaths'

async function getDirectorySize(dir: string): Promise<number> {
  let total = 0
  let entries: fs.Dirent[]
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      total += await getDirectorySize(fullPath)
    } else if (entry.isFile()) {
      try {
        total += (await fs.promises.stat(fullPath)).size
      } catch {
        // Skip files removed concurrently
      }
    }
  }
  return total
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export async function getAssetCacheStats(cacheDir = getAssetCacheDir()): Promise<IconCacheStats> {
  let entries: fs.Dirent[]
  try {
    entries = await fs.promises.readdir(cacheDir, { withFileTypes: true })
  } catch {
    return { count: 0, sizeBytes: 0, formattedSize: '0 B' }
  }

  const packageDirs = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
  let sizeBytes = 0
  for (const dir of packageDirs) {
    sizeBytes += await getDirectorySize(path.join(cacheDir, dir.name))
  }
  return { count: packageDirs.length, sizeBytes, formattedSize: formatBytes(sizeBytes) }
}

export async function clearAssetCache(cacheDir = getAssetCacheDir()): Promise<boolean> {
  try {
    await fs.promises.rm(cacheDir, { recursive: true, force: true })
    return true
  } catch (err) {
    console.error('[AssetCache] Failed to clear cosmetic asset cache:', err)
    return false
  }
}
