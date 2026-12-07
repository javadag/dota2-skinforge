import type { SchemaIndex } from '../../src/main/services/modifier/schema'
import type { ArmoryJsonSlot } from './armoryCatalog.types'
import { type OtherArmory, type DiscoveredOtherItem, otherArmoryTargetFor } from './otherArmoryTargets'
export {
  type OtherArmoryCategory,
  type OtherArmory,
  type OtherArmoryTarget,
  type DiscoveredOtherItem,
  otherArmoryTargetFor
} from './otherArmoryTargets'
export { collectOtherArmoryFindings } from './checkOtherArmory'

import { dedupeSlotMods, toMod } from './otherArmoryEntries'

export function otherArmoryEntryCount(other: OtherArmory): number {
  let count = 0
  for (const category of Object.values(other)) {
    for (const slot of category.slots ?? []) count += slot.mods.length
  }
  return count
}

function collectExistingIds(other: OtherArmory): Set<number> {
  const ids = new Set<number>()
  for (const category of Object.values(other)) {
    for (const slot of category.slots ?? []) {
      for (const mod of slot.mods) {
        if (typeof mod.id === 'number') ids.add(mod.id)
      }
    }
  }
  return ids
}

/**
 * Return a copy of `previous` with duplicate-ID style rows collapsed and any missing
 * non-hero items from `schema` inserted into their matching `(category, slot)`.
 */
export function syncOtherArmory(
  previous: OtherArmory,
  schema: SchemaIndex
): { next: OtherArmory; added: DiscoveredOtherItem[]; deduped: number } {
  const next = structuredClone(previous)
  let deduped = 0

  const slotIndex = new Map<string, ArmoryJsonSlot>()
  for (const [categoryKey, category] of Object.entries(next)) {
    for (const slot of category.slots ?? []) {
      deduped += dedupeSlotMods(slot, schema)
      slotIndex.set(`${categoryKey}/${slot.slot}`, slot)
    }
  }

  const existingIds = collectExistingIds(next)
  const added: DiscoveredOtherItem[] = []

  for (const item of schema.items.values()) {
    const id = Number(item.id)
    if (!Number.isFinite(id) || existingIds.has(id)) continue
    const target = otherArmoryTargetFor(item)
    if (!target) continue
    const slot = slotIndex.get(`${target.category}/${target.slot}`)
    if (!slot) continue

    const mod = toMod(item)
    slot.mods.push(mod)
    existingIds.add(id)
    added.push({ category: target.category, slot: target.slot, mod })
  }

  // Keep slots where new items arrived sorted alphabetically, matching the rest of the file.
  const touchedSlots = new Set(added.map((entry) => `${entry.category}/${entry.slot}`))
  for (const key of touchedSlots) {
    slotIndex.get(key)?.mods.sort((a, b) => a.name.localeCompare(b.name, 'en'))
  }

  return { next, added, deduped }
}
