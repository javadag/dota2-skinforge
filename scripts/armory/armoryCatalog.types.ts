/**
 * Raw JSON shapes used by the `scripts/armory/` generator and checker when reading,
 * validating, and writing `data/heroes_armory.json` and `data/other_armory.json`.
 *
 * These are intentionally slightly looser than the runtime types in
 * `src/shared/armory/armory.types.ts` (for example, `title` and `slots` may be absent in
 * malformed JSON before `armory:check` repairs it, while schema-backed items always carry a
 * numeric `id`).
 */
import type { ArmoryRarity, ArmorySetDef, HeroAttribute } from '../../src/shared/armory/armory.types'

/** One cosmetic item inside a slot's `mods` array in `heroes_armory.json` or `other_armory.json`. */
export interface ArmoryJsonItem {
  /** Valve schema item id from `items_game.txt`. */
  id: number
  name: string
  rarity?: ArmoryRarity
  img?: string
}

/** One equipment slot (e.g. `weapon`, `head`, `courier`) in `heroes_armory.json` or `other_armory.json`. */
export interface ArmoryJsonSlot {
  slot: string
  title?: string
  empty_img?: string
  mods: ArmoryJsonItem[]
}

/** One top-level hero entry in `data/heroes_armory.json` (keyed by hero name, e.g. `"axe"`). */
export interface HeroArmoryJsonEntry {
  tag?: string
  /** Primary attribute, written from the game's `AttributePrimary` by `npm run armory`. */
  attribute?: HeroAttribute
  slots?: ArmoryJsonSlot[]
  sets?: ArmorySetDef[]
  [key: string]: unknown
}

/** Full contents of `data/heroes_armory.json`, keyed by hero name. */
export type HeroesArmoryJson = Record<string, HeroArmoryJsonEntry>

/** One validation issue reported by `npm run armory:check` (for either hero or non-hero armory). */
export interface ArmoryCheckFinding {
  level: 'error' | 'info'
  where: string
  message: string
  /** Present when `npm run armory:fix` can repair the finding unattended. */
  repair?: () => void
}
