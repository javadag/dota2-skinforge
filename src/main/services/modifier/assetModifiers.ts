import { isNode, type VdfEntry, type VdfNode } from './vdf'

/** `asset_modifier`, `asset_modifier0`, `asset_modifier1`, ... */
export function isAssetModifierKey(key: string): boolean {
  return key.toLowerCase().startsWith('asset_modifier')
}

export function assetModifiers(node: VdfNode | undefined): VdfEntry[] {
  if (!node || node.opaque) return []
  return node.entries.filter((entry) => isAssetModifierKey(entry.key) && isNode(entry.value))
}
