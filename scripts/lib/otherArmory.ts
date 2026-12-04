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

function chooseCanonicalMod(group: ArmoryMod[], schemaItem: SchemaItem | undefined): ArmoryMod {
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
function dedupeSlotMods(slot: ArmorySlot, schema: SchemaIndex): number {
  const byId = new Map<number, ArmoryMod[]>()
  for (const mod of slot.mods) {
    if (typeof mod.id !== 'number') continue
    const group = byId.get(mod.id)
    if (group) group.push(mod)
    else byId.set(mod.id, [mod])
  }

  let removed = 0
  const emitted = new Set<number>()
  const nextMods: ArmoryMod[] = []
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

  const slotIndex = new Map<string, ArmorySlot>()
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

/**
 * Compare `data/other_armory.json` with `items_game.txt` and report duplicate, missing, or unknown items.
 */
export function collectOtherArmoryFindings(other: OtherArmory, schema: SchemaIndex): Finding[] {
  const findings: Finding[] = []
  const existingIds = new Set<number>()
  const slotIndex = new Map<string, ArmorySlot>()

  for (const [categoryKey, category] of Object.entries(other)) {
    for (const slot of category.slots ?? []) {
      const slotKey = `${categoryKey}/${slot.slot}`
      slotIndex.set(slotKey, slot)
      const byId = new Map<number, ArmoryMod[]>()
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
        const group = byId.get(mod.id)
        if (group) group.push(mod)
        else byId.set(mod.id, [mod])
        if (!schema.items.has(String(mod.id))) {
          findings.push({
            level: 'error',
            where: `${slotKey} #${mod.id} "${mod.name}"`,
            message: 'item id does not exist in items_game.txt'
          })
        }
      }

      for (const [id, group] of byId) {
        if (group.length <= 1) continue
        const canonical = chooseCanonicalMod(group, schema.items.get(String(id)))
        findings.push({
          level: 'error',
          where: `other_armory:${slotKey} #${id}`,
          message: `lists ${group.length} rows for #${id} (should collapse to "${canonical.name}")`,
          repair: () => {
            dedupeSlotMods(slot, schema)
          }
        })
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
