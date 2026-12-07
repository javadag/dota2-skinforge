import { applySplices, detectEol, find, getString, isNode, parseVdf, serializeValue, setEntry, type Splice } from './vdf'

/** Skip everything except `attribute_controlled_attached_particles`, and every entry inside it. */
const ATTACHED_PARTICLES_ONLY = (key: string, depth: number): boolean =>
  !(key.toLowerCase() === 'attribute_controlled_attached_particles' && depth === 1)

/**
 * Retarget `attribute_controlled_attached_particles` entries from `"attach_entity" "self"`
 * to `"parent"` for the given particle system paths.
 */
export function retargetAttachedParticlesToParent(
  text: string,
  systems: ReadonlySet<string>
): { text: string; updated: number; retargeted: Set<string> } {
  const retargeted = new Set<string>()
  if (!systems.size) return { text, updated: 0, retargeted }
  const wanted = new Set([...systems].map((s) => s.toLowerCase()))
  const doc = parseVdf(text, { opaque: ATTACHED_PARTICLES_ONLY })
  const section = find(doc.root, 'attribute_controlled_attached_particles')
  if (!section || !isNode(section.value)) return { text, updated: 0, retargeted }

  const eol = detectEol(text)
  const edits: Splice[] = []
  for (const entry of section.value.entries) {
    if (!isNode(entry.value)) continue
    const raw = text.slice(entry.valueStart, entry.valueEnd)
    if (!raw.toLowerCase().includes('"self"')) continue
    const node = parseVdf(raw).root
    const system = getString(node, 'system')?.toLowerCase()
    if (!system || !wanted.has(system)) continue
    if (getString(node, 'attach_entity')?.toLowerCase() !== 'self') continue
    setEntry(node, 'attach_entity', 'parent')
    retargeted.add(system)
    edits.push({ start: entry.valueStart, end: entry.valueEnd, text: serializeValue(node, 2, eol) })
  }
  if (!edits.length) return { text, updated: 0, retargeted }
  return { text: applySplices(text, edits), updated: edits.length, retargeted }
}
