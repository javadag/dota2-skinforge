import type { ArmorySetDef } from '../../src/shared/armory/armory.types'
import { isArmoryRarity } from '../../src/shared/armory/armoryIdentifiers'
import type { ArmoryJsonSlot } from './armoryCatalog.types'
import { type SchemaIndex, isPersonaSlot } from '../../src/main/services/modifier/schema'
import { isNode, materializeDeep, getNode } from '../../src/main/services/modifier/vdf'

function normalizeSetName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*-\s*bundle$/i, '')
    .replace(/\s+set$/i, '')
    .replace(/[^a-z0-9]/g, '')
}

function slugifySetId(owner: string, name: string, usedIds: ReadonlySet<string>): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
  const base = `${owner}_${slug || 'set'}`
  if (!usedIds.has(base)) return base
  let n = 2
  while (usedIds.has(`${base}_${n}`)) n++
  return `${base}_${n}`
}

/**
 * Discover new hero cosmetic sets from Valve `prefab: "bundle"` entries in `items_game.txt`.
 *
 * Existing sets from the previous armory are preserved untouched; this appends any new official
 * bundles whose pieces exist in the rebuilt `slots` and are not already represented.
 */
export function discoverNewBundleSets(
  schema: SchemaIndex,
  text: string,
  owner: string,
  slots: ArmoryJsonSlot[],
  existingSets: ArmorySetDef[]
): ArmorySetDef[] {
  const modSlotById = new Map<number, string>()
  for (const slot of slots) {
    for (const mod of slot.mods) modSlotById.set(mod.id, slot.slot)
  }

  const wearableByName = new Map<string, { id: number; slot: string }>()
  for (const item of schema.items.values()) {
    if (item.prefab !== 'wearable' || item.heroes.length !== 1 || item.heroes[0] !== owner) continue
    const id = Number(item.id)
    const slot = modSlotById.get(id)
    if (!slot) continue
    wearableByName.set(item.name.toLowerCase(), { id, slot })
  }

  const usedIds = new Set(existingSets.map((set) => set.id))
  const seenNames = new Set(existingSets.map((set) => normalizeSetName(set.name)))
  const seenPieceSets = existingSets.map((set) => new Set(set.items.map((piece) => piece.id)))
  const discovered: ArmorySetDef[] = []

  for (const item of schema.items.values()) {
    if (item.prefab !== 'bundle' || item.heroes.length !== 1 || item.heroes[0] !== owner) continue
    if (!item.image || item.image === 'econ/testitem_slot_empty' || item.image.startsWith('econ/bundles/')) continue
    if (/\s+pack$/i.test(item.name)) continue
    if (!isNode(item.entry.value)) continue
    materializeDeep(text, item.entry.value)

    const bundle = getNode(item.entry.value, 'bundle')
    if (!bundle || bundle.opaque) continue

    const pieces: ArmorySetDef['items'] = []
    const seenSlots = new Set<string>()
    for (const entry of bundle.entries) {
      const piece = wearableByName.get(entry.key.toLowerCase())
      if (piece && !seenSlots.has(piece.slot)) {
        seenSlots.add(piece.slot)
        pieces.push(piece)
      }
    }
    if (pieces.length < 3) continue

    const cleanName = item.name.replace(/\s*-\s*bundle$/i, '').trim()
    const normalized = normalizeSetName(cleanName)
    if (seenNames.has(normalized)) continue

    const pieceIds = new Set(pieces.map((piece) => piece.id))
    const alreadyCovered = seenPieceSets.some(
      (existing) =>
        (pieces.every((piece) => existing.has(piece.id)) && existing.size >= pieceIds.size) ||
        ([...existing].every((id) => pieceIds.has(id)) && pieceIds.size >= existing.size)
    )
    if (alreadyCovered) continue

    const id = slugifySetId(owner, cleanName, usedIds)
    const isPersona = pieces.some((piece) => isPersonaSlot(piece.slot))
    const rarity = item.rarity.trim().toLowerCase()
    const newSet: ArmorySetDef = {
      id,
      name: cleanName,
      ...(isArmoryRarity(rarity) ? { rarity } : {}),
      img: item.image,
      ...(isPersona ? { isPersona: true } : {}),
      items: pieces
    }
    discovered.push(newSet)
    usedIds.add(id)
    seenNames.add(normalized)
    seenPieceSets.push(pieceIds)
  }

  return discovered
}
