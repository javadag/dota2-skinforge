/**
 * Dota 2 SkinForge — Shared Game Constants (Single Source of Truth)
 *
 * All Dota 2 domain values that may change with game patches are declared here once
 * with `as const`, and their TypeScript types are derived directly from these values.
 * Keep this file pure (no Node, Electron, or DOM imports).
 */

/** Primary hero attributes written into `data/heroes_armory.json` from Valve's `AttributePrimary`. */
export const HERO_ATTRIBUTE_LABELS = {
  str: 'Strength',
  agi: 'Agility',
  int: 'Intelligence',
  uni: 'Universal'
} as const

export type HeroAttribute = keyof typeof HERO_ATTRIBUTE_LABELS

/** Valve item rarities stored in `data/heroes_armory.json` and `data/other_armory.json`. */
export const ARMORY_RARITIES = [
  'common',
  'uncommon',
  'rare',
  'mythical',
  'legendary',
  'immortal',
  'arcana',
  'ancient',
  'seasonal',
  'persona'
] as const

export type ArmoryRarity = (typeof ARMORY_RARITIES)[number]

/** Normalized UI rarity buckets used for badge colors, sorting, and picker filters. */
export const ITEM_RARITIES = [
  'arcana',
  'persona',
  'immortal',
  'legendary',
  'mythical',
  'rare',
  'uncommon',
  'common',
  'taunt',
  'voice',
  'ambient',
  'default'
] as const

export type ItemRarity = (typeof ITEM_RARITIES)[number]

/** Display order of rarity filter tabs in the cosmetic picker. */
export const PICKER_RARITY_ORDER = [
  'arcana',
  'persona',
  'immortal',
  'legendary',
  'mythical',
  'rare',
  'common',
  'taunt',
  'voice',
  'ambient'
] as const satisfies readonly ItemRarity[]

/** Display groupings for non-hero categories in `data/other_armory.json`. */
export const CATEGORY_GROUPS = ['world', 'interface'] as const

export type CategoryGroup = (typeof CATEGORY_GROUPS)[number]

/** Top-level armory sidebar groups (heroes + non-hero categories). */
export const ARMORY_CATEGORY_GROUPS = ['hero', ...CATEGORY_GROUPS] as const

export type ArmoryCategoryGroup = (typeof ARMORY_CATEGORY_GROUPS)[number]

/** Active hero loadout stances (base hero vs persona). */
export const HERO_STANCES = ['default', 'persona'] as const

export type HeroStance = (typeof HERO_STANCES)[number]

/** Well-known Valve and UI-synthetic slot identifiers referenced across main, renderer, and scripts. */
export const SPECIAL_SLOTS = {
  HERO_BASE: 'hero_base',
  PERSONA: 'persona',
  PERSONA_SELECTOR: 'persona_selector',
  COMPLETE_SET: 'complete_set',
  TAUNT: 'taunt'
} as const
