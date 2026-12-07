import {
  ARMORY_RARITIES,
  CATEGORY_GROUPS,
  HERO_ATTRIBUTE_LABELS,
  type ArmoryRarity,
  type CategoryGroup,
  type HeroAttribute
} from '../constants/dotaConstants'

const ARMORY_RARITY_SET: ReadonlySet<string> = new Set<string>(ARMORY_RARITIES)
const CATEGORY_GROUP_SET: ReadonlySet<string> = new Set<string>(CATEGORY_GROUPS)

export function isHeroAttribute(value?: string): value is HeroAttribute {
  return typeof value === 'string' && value in HERO_ATTRIBUTE_LABELS
}

export function isArmoryRarity(value?: string): value is ArmoryRarity {
  return typeof value === 'string' && ARMORY_RARITY_SET.has(value)
}

export function isCategoryGroup(value?: string): value is CategoryGroup {
  return typeof value === 'string' && CATEGORY_GROUP_SET.has(value)
}

/** Tags compare without case or punctuation: `anti-mage`, `Ancient Apparition`, `antimage`. */
export function normalizeEntityTag(tag: string): string {
  return tag.toLowerCase().replace(/[^a-z0-9]/g, '')
}
