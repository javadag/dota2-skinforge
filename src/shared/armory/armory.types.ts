import type { ArmoryRarity, CategoryGroup, HeroAttribute } from '../constants/dotaConstants'

export type { ArmoryRarity, CategoryGroup, HeroAttribute }

export interface ArmoryItem {
  /** Valve schema item id from `items_game.txt`. */
  id?: number
  name: string
  rarity?: ArmoryRarity
  img?: string
}

export interface ArmorySlot {
  slot: string
  title: string
  empty_img?: string
  mods: ArmoryItem[]
}

export interface ArmorySetDef {
  id: string
  name: string
  rarity?: ArmoryRarity
  img?: string
  isPersona?: boolean
  items: Array<{ slot: string; id: number }>
}

export interface ArmoryEntry {
  tag?: string
  attribute?: HeroAttribute
  slots: ArmorySlot[]
  sets?: ArmorySetDef[]
}

export interface RawCategoryEntry {
  tag?: string
  name?: string
  img?: string
  g?: CategoryGroup
  slots: ArmorySlot[]
}

export interface CatalogEntry {
  tag: string
  name?: string
  attribute?: HeroAttribute
  group?: CategoryGroup
  alias?: string[]
  img?: string
}
