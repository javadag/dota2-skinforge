import type { SchemaItem } from '../../src/main/services/modifier/schema'
import type { CategoryGroup } from '../../src/shared/armory/armory.types'
import type { ArmoryJsonItem, ArmoryJsonSlot } from './armoryCatalog.types'

export interface OtherArmoryCategory {
  tag?: string
  name: string
  img: string
  g: CategoryGroup
  slots: ArmoryJsonSlot[]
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
  mod: ArmoryJsonItem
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
