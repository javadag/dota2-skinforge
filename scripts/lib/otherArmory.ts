/**
 * Non-hero armory (`data/other_armory.json`) discovery and schema drift checks.
 *
 * Unlike `heroes_armory.json` (which is regenerated wholesale from `items_game.txt`),
 * `other_armory.json` preserves its existing entries so legacy display names, saved
 * loadouts, and hand-curated style rows never break, while discovering any new official
 * non-hero items Valve adds in `items_game.txt`.
 */

import type { SchemaIndex, SchemaItem } from '../../src/main/services/modifier/schema'
import type { ArmoryMod, ArmorySlot, Finding } from './armoryCheck'

export interface OtherArmoryCategory {
  tag?: string
  name: string
  img: string
  g: string
  slots: ArmorySlot[]
  [key: string]: unknown
}

export type OtherArmory = Record<string, OtherArmoryCategory>

export interface OtherArmoryTarget {
  category: string
  slot: string
}

export interface DiscoveredOtherItem {
  category: string
  slot: string
  mod: ArmoryMod
}

/**
 * Map a non-hero Valve schema item to its `(category, slot)` in `data/other_armory.json`.
 *
 * Returns `undefined` for hero items, defaults (represented by the UI's "Official Base"),
 * placeholder test items, and unsupported prefabs (loading screens, stickers, bundles, etc.).
 */
export function otherArmoryTargetFor(item: SchemaItem): OtherArmoryTarget | undefined {
  if (item.heroes.length > 0) return undefined
  if (item.prefab === 'default_item') return undefined
  if (!item.image || item.image === 'econ/testitem_slot_empty') return undefined
  // Valve's built-in defaults (e.g. "Default Ward", "No Kill Streak Effect") are already
  // represented by SkinForge's synthetic "Official Base" option.
  if (/^(?:default|no)\s+/i.test(item.name)) return undefined

  const slot = item.slot.toLowerCase()
  switch (item.prefab) {
    case 'courier':
      return slot === '' ? { category: 'courier', slot: 'courier' } : undefined
    case 'ward':
      return slot === '' ? { category: 'wards', slot: 'ward' } : undefined
    case 'terrain':
      return slot === '' ? { category: 'terrain', slot: 'map' } : undefined
    case 'direcreeps':
      return slot === '' ? { category: 'creeps', slot: 'dire' } : undefined
    case 'radiantcreeps':
      return slot === '' ? { category: 'creeps', slot: 'radiant' } : undefined
    case 'diresiegecreeps':
      return slot === '' ? { category: 'creeps', slot: 'siegedire' } : undefined
    case 'radiantsiegecreeps':
      return slot === '' ? { category: 'creeps', slot: 'siegeradiant' } : undefined
    case 'diretowers':
      return slot === '' ? { category: 'towers', slot: 'dire' } : undefined
    case 'radianttowers':
      return slot === '' ? { category: 'towers', slot: 'radiant' } : undefined
    case 'ancient':
      return slot === '' ? { category: 'ancient', slot: 'effect' } : undefined
    case 'roshan':
      return slot === '' ? { category: 'roshan', slot: 'effect' } : undefined
    case 'tormentor':
      return slot === '' ? { category: 'tormentor', slot: 'effect' } : undefined
    case 'misc':
      return slot === 'weather' ? { category: 'weather', slot: 'weather' } : undefined
    case 'music':
      return slot === '' ? { category: 'music_packs', slot: 'sound' } : undefined
    case 'announcer':
      if (slot === 'announcer') return { category: 'announcers', slot: 'announcer' }
      if (slot === 'mega_kills') return { category: 'announcers', slot: 'megakills' }
      return undefined
    case 'versus_screen':
      return slot === '' ? { category: 'versus_screen', slot: 'effect' } : undefined
    case 'hud_skin':
      return slot === '' ? { category: 'huds', slot: 'hud' } : undefined
    case 'streak_effect':
      return slot === '' ? { category: 'kill_streak', slot: 'effect' } : undefined
    case 'cursor_pack':
      return slot === '' ? { category: 'cursor', slot: 'cursor' } : undefined
    default:
      return undefined
  }
}

function toMod(item: SchemaItem): ArmoryMod {
  const rarity = item.rarity.trim().toLowerCase()
  return {
    name: item.name,
    ...(rarity ? { rarity } : {}),
    img: item.image,
    id: Number(item.id)
  }
}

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
 * Return a copy of `previous` with any missing non-hero items from `schema` inserted into
 * their matching `(category, slot)`. Existing rows and category metadata are preserved.
 */
export function syncOtherArmory(previous: OtherArmory, schema: SchemaIndex): { next: OtherArmory; added: DiscoveredOtherItem[] } {
  const next = structuredClone(previous)
  const existingIds = collectExistingIds(next)
  const added: DiscoveredOtherItem[] = []

  const slotIndex = new Map<string, ArmorySlot>()
  for (const [categoryKey, category] of Object.entries(next)) {
    for (const slot of category.slots ?? []) {
      slotIndex.set(`${categoryKey}/${slot.slot}`, slot)
    }
  }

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

  return { next, added }
}

/**
 * Compare `data/other_armory.json` with `items_game.txt` and report missing or unknown items.
 */
export function collectOtherArmoryFindings(other: OtherArmory, schema: SchemaIndex): Finding[] {
  const findings: Finding[] = []
  const existingIds = new Set<number>()
  const slotIndex = new Map<string, ArmorySlot>()

  for (const [categoryKey, category] of Object.entries(other)) {
    for (const slot of category.slots ?? []) {
      const slotKey = `${categoryKey}/${slot.slot}`
      slotIndex.set(slotKey, slot)
      for (const mod of slot.mods) {
        if (typeof mod.id !== 'number') {
          findings.push({
            level: 'error',
            where: `${slotKey} "${mod.name}"`,
            message: 'item has no numeric schema id'
          })
          continue
        }
        existingIds.add(mod.id)
        if (!schema.items.has(String(mod.id))) {
          findings.push({
            level: 'error',
            where: `${slotKey} #${mod.id} "${mod.name}"`,
            message: 'item id does not exist in items_game.txt'
          })
        }
      }
    }
  }

  for (const item of schema.items.values()) {
    const id = Number(item.id)
    if (!Number.isFinite(id) || existingIds.has(id)) continue
    const target = otherArmoryTargetFor(item)
    if (!target) continue
    const slotKey = `${target.category}/${target.slot}`
    const slot = slotIndex.get(slotKey)
    if (!slot) continue

    const mod = toMod(item)
    findings.push({
      level: 'error',
      where: `other_armory:${slotKey}`,
      message: `missing #${mod.id} "${mod.name}" from items_game.txt`,
      repair: () => {
        if (slot.mods.some((existing) => existing.id === mod.id)) return
        slot.mods.push(mod)
        slot.mods.sort((a, b) => a.name.localeCompare(b.name, 'en'))
      }
    })
  }

  return findings
}
