import { type VpkIndex, readEntry } from '../dota/vpkService'
import { type AssetFile } from './assetReceipt'

const ASSET_REF = /[a-z0-9_][a-z0-9_./-]{5,}\.(?:vmdl|vmat|vtex|vpcf|vsndevts|vsnd|vsnap)(?:_c)?(?![a-z0-9_./-])/g

export function kindOf(p: string): AssetFile['kind'] {
  if (p.endsWith('.vmdl')) return 'model'
  if (p.endsWith('.vpcf')) return 'effect'
  if (p.endsWith('.vmat')) return 'material'
  if (p.endsWith('.vtex')) return 'texture'
  if (p.endsWith('.vsnd')) return 'sound'
  if (p.endsWith('.vsndevts')) return 'soundevent'
  return 'snapshot'
}

/** Every asset path mentioned inside a compiled file. */
export function refsInside(bytes: Buffer): string[] {
  const text = bytes.toString('latin1')
  const out = new Set<string>()
  for (const m of text.matchAll(ASSET_REF)) {
    const ref = m[0].replace(/^[^a-z0-9]+/, '').replace(/_c$/, '')
    if (ref.startsWith('dota_addons/') || ref.startsWith('#')) continue
    if (!/^(materials|models|particles|sounds|soundevents)\//.test(ref)) continue
    // `.vsnap` only lives under particles/; anything else is a mis-joined string.
    if (ref.endsWith('.vsnap') && !ref.startsWith('particles/')) continue
    out.add(ref)
  }
  return [...out]
}

export interface ReceiptOptions {
  index?: VpkIndex
  indexes?: VpkIndex[]
  /** Cache of archive lookups, so a whole build reuses one pass. */
  cache?: Map<string, Buffer | null>
}

export const LEAF_ASSET_KINDS = new Set<AssetFile['kind']>(['texture', 'sound', 'snapshot'])

export function readerFor(options: ReceiptOptions) {
  const cache = options.cache ?? new Map<string, Buffer | null>()
  const indices: VpkIndex[] = [...(options.indexes ?? []), ...(options.index ? [options.index] : [])]

  const exists = (rel: string): boolean => {
    const clean = rel.replace(/\\/g, '/')
    if (cache.has(clean)) return cache.get(clean) !== null
    for (const candidate of clean.endsWith('_c') ? [clean] : [`${clean}_c`, clean]) {
      for (const idx of indices) {
        if (idx.entries.has(candidate)) return true
      }
    }
    return false
  }

  const read = (rel: string): Buffer | null => {
    const clean = rel.replace(/\\/g, '/')
    if (cache.has(clean)) return cache.get(clean) ?? null
    let found: Buffer | null = null
    for (const candidate of clean.endsWith('_c') ? [clean] : [`${clean}_c`, clean]) {
      for (const idx of indices) {
        const bytes = readEntry(idx, candidate)
        if (bytes) {
          found = bytes
          break
        }
      }
      if (found) break
    }
    cache.set(clean, found)
    return found
  }

  return { exists, read }
}
