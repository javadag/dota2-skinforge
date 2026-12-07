import type { HeroArmoryJsonEntry } from './armoryCatalog.types'

/** Remove every external URL from an armory entry, wherever it hides. */
function pruneExternal<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => pruneExternal(item)) as unknown as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (typeof child === 'string' && /^https?:\/\//i.test(child)) continue
      out[key] = pruneExternal(child)
    }
    return out as unknown as T
  }
  return value
}

export function withoutExternalFields(entry: HeroArmoryJsonEntry | undefined): Record<string, unknown> {
  const out = pruneExternal({ ...(entry ?? {}) }) as Record<string, unknown>
  // Hero art comes from `assets/heroes/<canonical>.png`, taunts come from the generated
  // `taunt` slot, and portrait metadata from the old dataset — none of it needs an
  // external image host. `empty_img` survives here only as Valve `econ/...` paths (http
  // variants are pruned above); the renderer loads them from the bundled icon pack.
  delete out.portrait
  delete out.taunt
  delete out.gamesets
  return out
}
