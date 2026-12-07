import styleData from '../../data/itemStyles.json'
import otherArmoryData from '../../data/other_armory.json'
import armoryData from '../../data/heroes_armory.json'

interface Mod {
  id: number
  name: string
  rarity?: string
  img?: string
}

interface Slot {
  slot: string
  mods: Mod[]
}

interface Entry {
  tag?: string
  name?: string
  img?: string
  g?: string
  attribute?: string
  slots: Slot[]
  sets?: Array<{ id: string; name: string; img?: string; items: Array<{ slot: string; id: number }> }>
}

export const armory = armoryData as unknown as Record<string, Entry>

export const otherArmory = otherArmoryData as unknown as Record<string, Entry>

export const styleItems = (styleData as unknown as { items: Record<string, unknown> }).items
