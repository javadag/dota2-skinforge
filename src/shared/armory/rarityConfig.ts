/**
 * Dota 2 SkinForge — Cosmetic Rarity Configuration & Classification
 */

import { PICKER_RARITY_ORDER, type ArmoryRarity, type ItemRarity } from '../constants/dotaConstants'

export { PICKER_RARITY_ORDER, type ItemRarity }

export interface RarityConfigItem {
  name: string
  color: string
  glow: string
  bg1: string
  bg2: string
}

export interface ItemDescriptor {
  id?: string | number
  name?: string
  rarity?: ItemRarity | string
  isDefault?: boolean
  img?: string
}

export const RARITY_CONFIG: Record<ItemRarity, RarityConfigItem> = {
  arcana: {
    name: 'Arcana',
    color: '#00e5ff',
    glow: 'rgba(0, 229, 255, 0.55)',
    bg1: '#072b38',
    bg2: '#021219'
  },
  persona: {
    name: 'Persona',
    color: '#ec4899',
    glow: 'rgba(236, 72, 153, 0.55)',
    bg1: '#380a27',
    bg2: '#160410'
  },
  immortal: {
    name: 'Immortal',
    color: '#eab308',
    glow: 'rgba(234, 179, 8, 0.55)',
    bg1: '#362402',
    bg2: '#160e01'
  },
  legendary: {
    name: 'Legendary',
    color: '#a855f7',
    glow: 'rgba(168, 85, 247, 0.55)',
    bg1: '#260a3a',
    bg2: '#10031a'
  },
  mythical: {
    name: 'Mythical',
    color: '#8b5cf6',
    glow: 'rgba(139, 92, 246, 0.5)',
    bg1: '#200e38',
    bg2: '#0d0518'
  },
  rare: {
    name: 'Rare',
    color: '#3b82f6',
    glow: 'rgba(59, 130, 246, 0.45)',
    bg1: '#0a1d3d',
    bg2: '#040d1a'
  },
  uncommon: {
    name: 'Uncommon',
    color: '#06b6d4',
    glow: 'rgba(6, 182, 212, 0.4)',
    bg1: '#06242c',
    bg2: '#020f12'
  },
  common: {
    name: 'Common',
    color: '#94a3b8',
    glow: 'rgba(148, 163, 184, 0.3)',
    bg1: '#141a29',
    bg2: '#090c13'
  },
  taunt: {
    name: 'Taunt',
    color: '#f97316',
    glow: 'rgba(249, 115, 22, 0.5)',
    bg1: '#331505',
    bg2: '#140802'
  },
  voice: {
    name: 'Voice',
    color: '#10b981',
    glow: 'rgba(16, 185, 129, 0.5)',
    bg1: '#06261c',
    bg2: '#02120d'
  },
  ambient: {
    name: 'Ambient',
    color: '#e879f9',
    glow: 'rgba(232, 121, 249, 0.5)',
    bg1: '#2e0a35',
    bg2: '#130417'
  },
  default: {
    name: 'Base',
    color: '#64748b',
    glow: 'rgba(100, 116, 139, 0.25)',
    bg1: '#0f1422',
    bg2: '#070a12'
  }
}

/** Canonical rarest-first ranking (higher number = rarer). Single source of truth. */
export const RARITY_RANK: Record<ItemRarity | ArmoryRarity, number> = {
  arcana: 8,
  immortal: 7,
  legendary: 6,
  mythical: 5,
  rare: 4,
  uncommon: 3,
  common: 2,
  ancient: 4,
  seasonal: 1,
  persona: 1,
  taunt: 0,
  voice: 0,
  ambient: 0,
  default: 0
}

export function rarityRank(rarity?: string): number {
  const key = (rarity || '').toLowerCase().trim()
  return key in RARITY_RANK ? RARITY_RANK[key as keyof typeof RARITY_RANK] : 0
}

/**
 * Ordered substring rules mapping raw Valve rarity tags to UI rarity buckets.
 * Order matters: `uncommon` must precede `common`, and `arcana`/`persona` precede generic tags.
 */
const RARITY_TAG_RULES: ReadonlyArray<readonly [needle: string, rarity: ItemRarity]> = [
  ['arcana', 'arcana'],
  ['persona', 'persona'],
  ['immortal', 'immortal'],
  ['legendary', 'legendary'],
  ['mythical', 'mythical'],
  ['uncommon', 'uncommon'],
  ['common', 'common'],
  ['rare', 'rare'],
  ['seasonal', 'rare'],
  ['ancient', 'rare'],
  ['taunt', 'taunt'],
  ['voice', 'voice'],
  ['sound', 'voice'],
  ['gem', 'ambient'],
  ['ambient', 'ambient'],
  ['particle', 'ambient']
]

/**
 * Fallback name heuristics ONLY when the rarity tag is completely absent.
 * Never infer 'immortal' or 'golden' from item names (e.g. "Immortals Pride", "Golden Walrus Whacker").
 */
const RARITY_NAME_FALLBACK_RULES: ReadonlyArray<readonly [needle: string, rarity: ItemRarity]> = [
  ['taunt:', 'taunt'],
  ['voice pack', 'voice'],
  ['announcer', 'voice'],
  ['ambient', 'ambient'],
  ['particle', 'ambient'],
  ['arcana', 'arcana'],
  ['persona', 'persona']
]

export function getItemRarityKey(item?: ItemDescriptor | null): ItemRarity {
  if (!item) return 'default'
  if (item.isDefault) return 'common'
  const tag = (item.rarity || '').toLowerCase().trim()

  // 1. Prioritize authoritative Valve tag / rarity
  if (tag) {
    for (const [needle, rarity] of RARITY_TAG_RULES) {
      if (tag.includes(needle)) return rarity
    }
    return 'rare'
  }

  // 2. Fallback heuristic ONLY when tag is completely absent
  const name = (item.name || '').toLowerCase()
  if (name.startsWith('taunt')) return 'taunt'
  for (const [needle, rarity] of RARITY_NAME_FALLBACK_RULES) {
    if (name.includes(needle)) return rarity
  }

  return 'rare'
}

export function getRarityConfig(item?: ItemDescriptor | null): RarityConfigItem {
  const key = getItemRarityKey(item)
  return RARITY_CONFIG[key] || RARITY_CONFIG.rare
}
