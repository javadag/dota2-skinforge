import type { VdfEntry, VdfNode, VdfValue } from './parseVdf'

// ---------------------------------------------------------------------------
// Lookups (KeyValues keys are matched case-insensitively)
// ---------------------------------------------------------------------------

export function isNode(value: VdfValue): value is VdfNode {
  return typeof value === 'object' && value !== null
}

export function find(node: VdfNode | undefined, key: string): VdfEntry | undefined {
  if (!node || node.opaque) return undefined
  const needle = key.toLowerCase()
  for (const entry of node.entries) if (entry.key.toLowerCase() === needle) return entry
  return undefined
}

export function findAll(node: VdfNode | undefined, key: string): VdfEntry[] {
  if (!node || node.opaque) return []
  const needle = key.toLowerCase()
  return node.entries.filter((entry) => entry.key.toLowerCase() === needle)
}

export function getString(node: VdfNode | undefined, key: string): string | undefined {
  const entry = find(node, key)
  return entry && !isNode(entry.value) ? entry.value : undefined
}

export function getNode(node: VdfNode | undefined, key: string): VdfNode | undefined {
  const entry = find(node, key)
  return entry && isNode(entry.value) ? entry.value : undefined
}

// ---------------------------------------------------------------------------
// Mutation (used on cloned nodes, whose spans are intentionally discarded)
// ---------------------------------------------------------------------------

export function cloneNode(node: VdfNode): VdfNode {
  if (node.opaque) throw new Error('Cannot clone an opaque node — materialize it first')
  return {
    start: node.start,
    end: node.end,
    entries: node.entries.map((entry) => ({
      ...entry,
      value: isNode(entry.value) ? cloneNode(entry.value) : entry.value
    }))
  }
}

/** Replace the first entry with `key`, or append a new one. */
export function setEntry(node: VdfNode, key: string, value: VdfValue): void {
  const existing = find(node, key)
  if (existing) {
    existing.value = value
    return
  }
  node.entries.push({ key, value, keyStart: 0, keyEnd: 0, valueStart: 0, valueEnd: 0 })
}

export function removeEntries(node: VdfNode, predicate: (entry: VdfEntry) => boolean): void {
  node.entries = node.entries.filter((entry) => !predicate(entry))
}

export function removeKey(node: VdfNode, key: string): void {
  const needle = key.toLowerCase()
  removeEntries(node, (entry) => entry.key.toLowerCase() === needle)
}
