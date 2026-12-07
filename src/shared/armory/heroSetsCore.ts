/**
 * Pure hero-set hydration helpers without static JSON imports.
 *
 * Shared by both the renderer (`heroSets.ts`) and tests so the main bundle does not
 * embed duplicate copies of `heroes_armory.json` or `reconnect-rules.json`.
 */

import type { ArmoryEntry, ArmoryItem, ArmoryRarity, ArmorySetDef } from './armory.types'
import { isArmoryRarity } from './armoryIdentifiers'
import { rarityRank } from './rarityConfig'

export interface HeroSetItem {
  slot: string
  name: string
  rarity?: ArmoryRarity
  img?: string
}

export interface HeroSet {
  id: string
  name: string
  rarity?: ArmoryRarity
  img?: string
  isPersona?: boolean
  items: HeroSetItem[]
}

export type SetExclusionsMap = Partial<Record<string, ArmorySetDef['items']>>

/** Determine the highest/effective rarity of a set (accounting for Arcana/Immortal pieces). */
export function getSetEffectiveRarity(set: HeroSet): ArmoryRarity {
  if (set.isPersona) return 'persona'
  const rawSetRarity = (set.rarity || '').toLowerCase().trim()
  let bestRarity: ArmoryRarity = isArmoryRarity(rawSetRarity) ? rawSetRarity : 'common'
  let bestScore = rarityRank(bestRarity)

  for (const it of set.items || []) {
    const itRarity = (it.rarity || '').toLowerCase().trim()
    if (!isArmoryRarity(itRarity)) continue
    const itScore = rarityRank(itRarity)
    if (itScore > bestScore) {
      bestScore = itScore
      bestRarity = itRarity
    }
  }

  return bestRarity
}

/** Sort hero sets by rarity (rarest first), then alphabetically by name. */
export function sortSetsByRarity(sets: HeroSet[]): HeroSet[] {
  return [...sets].sort((a, b) => {
    const diff = rarityRank(getSetEffectiveRarity(b)) - rarityRank(getSetEffectiveRarity(a))
    if (diff !== 0) return diff
    return a.name.localeCompare(b.name, 'en')
  })
}

/**
 * Resolve a hero's sets against its slots. The first row carrying an id is the base item
 * — style variants share the id — and that is the row a set piece names.
 */
export function hydrateHeroSets(
  entry: ArmoryEntry | undefined,
  sets: ArmorySetDef[] | undefined,
  exclusionsBySet: SetExclusionsMap
): HeroSet[] {
  if (!entry || !sets?.length) return []
  const bySlotAndId = new Map<string, ArmoryItem>()
  for (const slot of entry.slots) {
    for (const mod of slot.mods) {
      if (mod.id == null) continue
      const key = `${slot.slot}:${mod.id}`
      if (!bySlotAndId.has(key)) bySlotAndId.set(key, mod)
    }
  }

  const out: HeroSet[] = []
  for (const set of sets) {
    const exclusions = exclusionsBySet[set.id]
    const items: HeroSetItem[] = []
    for (const piece of set.items) {
      if (exclusions?.some(({ slot, id }) => slot === piece.slot && id === piece.id)) continue
      const mod = bySlotAndId.get(`${piece.slot}:${piece.id}`)
      if (mod) items.push({ slot: piece.slot, name: mod.name, rarity: mod.rarity, img: mod.img })
    }
    if (items.length) {
      out.push({ id: set.id, name: set.name, rarity: set.rarity, img: set.img, isPersona: set.isPersona, items })
    }
  }
  return sortSetsByRarity(out)
}
