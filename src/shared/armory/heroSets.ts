/**
 * Dota 2 SkinForge — cosmetic sets for a hero.
 *
 * Sets live inside `data/heroes_armory.json`: a set lists its pieces as `{slot, id}` and
 * this resolves each piece to the armory row it equips, so a piece's name, rarity and
 * icon are stored once (on the row) instead of being copied into every set that uses it.
 */
import { findReconnectRule, type ReconnectRule } from '../utils/reconnectRules'
import { getRawHeroArmory } from './armoryCatalog'
import { normalizeEntityTag } from './armoryTypes'
import {
  getSetEffectiveRarity,
  hydrateHeroSets,
  sortSetsByRarity,
  type HeroSet,
  type HeroSetItem,
  type SetExclusionsMap
} from './heroSetsCore'

export { getSetEffectiveRarity, sortSetsByRarity, type HeroSet, type HeroSetItem }

const normalizedSets = new Map<string, HeroSet[]>()
let reconnectOverrides: readonly ReconnectRule[] = []

/**
 * Hydrate hero sets and optional reconnect advisory rules after `initArmoryCatalog()` has run.
 * Keeps `reconnect-rules.json` out of the renderer JS bundle so `resources/data/` is the
 * sole source of truth.
 */
export function initHeroSets(rules: readonly ReconnectRule[], exclusionsBySet: SetExclusionsMap = {}): void {
  normalizedSets.clear()
  for (const [key, entry] of Object.entries(getRawHeroArmory())) {
    const sets = hydrateHeroSets(entry, entry.sets, exclusionsBySet)
    if (!sets.length) continue
    normalizedSets.set(normalizeEntityTag(key), sets)
    if (entry.tag) normalizedSets.set(normalizeEntityTag(entry.tag), sets)
  }
  reconnectOverrides = rules
}

/** Retrieve all cosmetic sets for a hero, pre-sorted by rarity (rarest first). */
export function getHeroSets(heroTag: string): HeroSet[] {
  return normalizedSets.get(normalizeEntityTag(heroTag)) ?? []
}

/** Optional advisory companion slot hint for a hero slot (never forces selection). */
export function recommendedSlotFor(heroTag: string, slot: string): string | undefined {
  return findReconnectRule(reconnectOverrides, heroTag, slot)?.recommendedSlot
}

/** Check if an item belongs to a known set for the hero. */
export function findSetForItem(heroTag: string, itemName: string): HeroSet | undefined {
  const sets = getHeroSets(heroTag)
  const cleanItem = itemName.split(' - ')[0].trim().toLowerCase()
  const lowerName = itemName.toLowerCase()
  return sets.find((s) => s.items.some((it) => it.name.toLowerCase() === cleanItem || it.name.toLowerCase() === lowerName))
}

/** Check if all items in a set are currently equipped in the hero's slots. */
export function isSetEquipped(set: HeroSet, currentSlots: Record<string, string>): boolean {
  if (!set.items.length) return false
  return set.items.every((it) => {
    const equipped = currentSlots[it.slot]
    if (!equipped) return false
    const lowerEquipped = equipped.toLowerCase()
    const lowerPiece = it.name.toLowerCase()
    return lowerEquipped === lowerPiece || lowerEquipped.startsWith(lowerPiece + ' - ')
  })
}
