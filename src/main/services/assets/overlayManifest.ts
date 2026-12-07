import fs from 'fs'
import path from 'path'
import type { ReconnectRule } from '../../../shared/armory/reconnectRules'
import { getAppRoot, getAssetCacheDir, getDataPath } from '../app/appPaths'
import type { CosmeticAssetEntry, CosmeticAssetsManifest } from './overlay.types'

let cache: CosmeticAssetsManifest | null = null

export function loadManifest(): CosmeticAssetsManifest {
  if (cache) return cache
  const manifestPath = getDataPath('cosmetic-assets.json')
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as CosmeticAssetsManifest
    if (!parsed || typeof parsed !== 'object' || !parsed.items || typeof parsed.items !== 'object') {
      throw new Error('manifest is missing its "items" map')
    }
    // Reconnect rules and set exclusions live in `reconnect-rules.json` so the renderer
    // can import them without pulling `cosmetic-assets.items` into its bundle.
    if (!parsed.reconnectRules || !parsed.setExcludedItems) {
      try {
        const rules = JSON.parse(fs.readFileSync(getDataPath('reconnect-rules.json'), 'utf-8')) as {
          reconnectRules?: ReconnectRule[]
          setExcludedItems?: Record<string, Array<{ slot: string; id: number }>>
        }
        parsed.reconnectRules ??= rules.reconnectRules
        parsed.setExcludedItems ??= rules.setExcludedItems
      } catch {
        // Optional when minimal fixtures omit reconnect-rules.json.
      }
    }
    cache = parsed
    return cache
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    throw new Error(`Try again please. Failed to load cosmetic-assets.json (${manifestPath}): ${reason}`, { cause: err })
  }
}

/** Re-read the manifest for a build so a dev session never uses an earlier edit. */
export function loadManifestFresh(): CosmeticAssetsManifest {
  cache = null
  return loadManifest()
}

export function entryFor(itemId: number | string, manifest = loadManifest()): CosmeticAssetEntry | null {
  return manifest.items[String(itemId)] ?? null
}

/** Folders searched, in order, for `<group>/<file>`. */
export function sourceRoots(group: string): string[] {
  const baseDirs: string[] = []
  const env = process.env.SKINFORGE_ASSET_SOURCE?.trim()
  if (env) baseDirs.push(path.resolve(getAppRoot(), env))

  // User cache directory (downloaded packages from Cloudflare R2)
  baseDirs.push(getAssetCacheDir())

  // Local data fallback directory
  baseDirs.push(path.join(getAppRoot(), 'data', 'cosmetic-assets'))

  return baseDirs.map((root) => path.join(root, group))
}

export function resolveFile(group: string, rel: string): string | null {
  for (const root of sourceRoots(group)) {
    if (root.includes('://')) continue
    const candidate = path.join(root, rel.replace(/\//g, path.sep))
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}
