import type { SchemaItem, SchemaIndex } from '../../src/main/services/modifier/schema'
import { isArmoryRarity } from '../../src/shared/armory/armoryIdentifiers'
import type { ArmoryJsonItem, ArmoryJsonSlot } from './armoryCatalog.types'

export function toMod(item: SchemaItem): ArmoryJsonItem {
  const rarity = item.rarity.trim().toLowerCase()
  return {
    name: item.name,
    ...(isArmoryRarity(rarity) ? { rarity } : {}),
    img: item.image,
    id: Number(item.id)
  }
}

export function chooseCanonicalMod(group: ArmoryJsonItem[], schemaItem: SchemaItem | undefined): ArmoryJsonItem {
  if (schemaItem) {
    const exact = group.find((mod) => mod.name.toLowerCase() === schemaItem.name.toLowerCase())
    if (exact) return exact
    if (schemaItem.image) return toMod(schemaItem)
  }
  const nonStyle = group.filter((mod) => !/\bstyle\s*\d+$/i.test(mod.name))
  const pool = nonStyle.length > 0 ? nonStyle : group
  return [...pool].sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name, 'en'))[0]
}

/** Collapse duplicate-ID rows inside one slot to a single canonical row so the style dropdown owns styles. */
export function dedupeSlotMods(slot: ArmoryJsonSlot, schema: SchemaIndex): number {
  const byId = new Map<number, ArmoryJsonItem[]>()
  for (const mod of slot.mods) {
    if (typeof mod.id !== 'number') continue
    const group = byId.get(mod.id)
    if (group) group.push(mod)
    else byId.set(mod.id, [mod])
  }

  let removed = 0
  const emitted = new Set<number>()
  const nextMods: ArmoryJsonItem[] = []
  for (const mod of slot.mods) {
    if (typeof mod.id !== 'number') {
      nextMods.push(mod)
      continue
    }
    if (emitted.has(mod.id)) continue
    emitted.add(mod.id)
    const group = byId.get(mod.id)!
    if (group.length === 1) {
      nextMods.push(mod)
    } else {
      removed += group.length - 1
      nextMods.push(chooseCanonicalMod(group, schema.items.get(String(mod.id))))
    }
  }

  if (removed > 0) {
    nextMods.sort((a, b) => a.name.localeCompare(b.name, 'en'))
    slot.mods = nextMods
  }
  return removed
}
