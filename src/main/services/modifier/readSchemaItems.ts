import { type VdfNode, materializeDeep, getNode, findAll, isNode, getString, type VdfEntry } from './vdf'
import { type SchemaItem } from './schema.types'

/**
 * `baseitem` items are the default for a non-hero category. The schema declares the
 * category through `prefab`; the slot ids here are the ones `data/other_armory.json`
 * exposes, so a pick from the UI lands on the right default block.
 *
 * `announcer` is the one prefab with two defaults (normal and mega-kills), so its entries
 * are keyed by `<prefab>:<item_slot>` first and fall back to the bare prefab.
 */
export const BASE_ITEM_SLOTS: Record<string, { owner: string; slot: string }> = {
  music: { owner: 'music_packs', slot: 'sound' },
  radiantcreeps: { owner: 'creeps', slot: 'radiant' },
  direcreeps: { owner: 'creeps', slot: 'dire' },
  radiantsiegecreeps: { owner: 'creeps', slot: 'siegeradiant' },
  diresiegecreeps: { owner: 'creeps', slot: 'siegedire' },
  radianttowers: { owner: 'towers', slot: 'radiant' },
  diretowers: { owner: 'towers', slot: 'dire' },
  courier: { owner: 'courier', slot: 'courier' },
  ward: { owner: 'wards', slot: 'ward' },
  weather: { owner: 'weather', slot: 'weather' },
  terrain: { owner: 'terrain', slot: 'map' },
  cursor_pack: { owner: 'cursor', slot: 'cursor' },
  hud_skin: { owner: 'huds', slot: 'hud' },
  loading_screen: { owner: 'loadscreens', slot: 'loading_screen' },
  announcer: { owner: 'announcers', slot: 'announcer' },
  'announcer:mega_kills': { owner: 'announcers', slot: 'megakills' },
  roshan: { owner: 'roshan', slot: 'effect' },
  ancient: { owner: 'ancient', slot: 'effect' },
  tormentor: { owner: 'tormentor', slot: 'effect' },
  versus_screen: { owner: 'versus_screen', slot: 'effect' },
  kill_effect: { owner: 'kill_streak', slot: 'effect' },
  streak_effect: { owner: 'kill_streak', slot: 'effect' }
}

const HERO_PREFIX = 'npc_dota_hero_'

function readHeroes(node: VdfNode | undefined): string[] {
  if (!node) return []
  return node.entries.map((entry) => (entry.key.startsWith(HERO_PREFIX) ? entry.key.slice(HERO_PREFIX.length) : entry.key))
}

export interface RawItem extends Omit<SchemaItem, 'resolvedSlot' | 'slotSource' | 'forcesDefaultSlots' | 'forcesDefaultExceptions'> {
  baseItem: boolean
}

/**
 * `force_default_item_into_slot_index_when_equipped` lives inside the `visuals` block, which
 * the initial parse leaves opaque so indexing stays cheap. Only a couple of items in the whole
 * schema declare it, so rather than materializing 26,000 visuals blocks we locate the marker
 * in the raw text, map each hit to its item through the spans we already recorded, and
 * materialize just those.
 */
const FORCE_DEFAULT_MARKER = 'force_default_item_into_slot_index_when_equipped'

export function readForcedDefaultSlots(text: string, items: Map<string, SchemaItem>): Map<string, { slots: string[]; except: string[] }> {
  const result = new Map<string, { slots: string[]; except: string[] }>()
  const owners = new Set<string>()

  for (let offset = text.indexOf(FORCE_DEFAULT_MARKER); offset !== -1; offset = text.indexOf(FORCE_DEFAULT_MARKER, offset + 1)) {
    for (const item of items.values()) {
      const node = item.entry.value
      if (typeof node === 'string') continue
      if (offset >= node.start && offset <= node.end) {
        owners.add(item.id)
        break
      }
    }
  }

  for (const id of owners) {
    const item = items.get(id)
    const node = item?.entry.value
    if (!item || !node || typeof node === 'string') continue
    materializeDeep(text, node)
    const visuals = getNode(node, 'visuals')
    if (!visuals) continue

    const named = findAll(visuals, 'asset_modifier')
      .map((entry) => entry.value)
      .filter((value): value is VdfNode => isNode(value) && getString(value, 'type') === 'named_value')

    const forces = named.some((value) => getString(value, 'asset') === FORCE_DEFAULT_MARKER)
    if (!forces) continue

    const exceptionIds = named
      .filter((value) => getString(value, 'asset') === `${FORCE_DEFAULT_MARKER}_exception_itemdef`)
      .map((value) => getString(value, 'value') ?? '')
      .filter((value) => value !== '' && items.has(value))
    // The exception itemdefs are items in the forced slot, which names that slot for us
    // without needing an index -> slot table.
    const exceptionSlots = [
      ...new Set(exceptionIds.map((value) => items.get(value)?.resolvedSlot).filter((slot): slot is string => Boolean(slot)))
    ]
    result.set(id, {
      slots: exceptionSlots.length === 1 ? exceptionSlots : [],
      except: exceptionIds
    })
  }

  return result
}

export function readItem(entry: VdfEntry): RawItem | null {
  const node = entry.value
  if (!isNode(node)) return null
  const name = getString(node, 'name')
  if (!name) return null
  return {
    id: entry.key,
    name,
    prefab: getString(node, 'prefab') ?? '',
    // Valve writes `item_slot` lowercase everywhere except item 5844 ("Legs"), which would
    // otherwise give Drow Ranger a second slot group and no default item to apply it to.
    slot: (getString(node, 'item_slot') ?? '').toLowerCase(),
    rarity: getString(node, 'item_rarity') ?? '',
    heroes: readHeroes(getNode(node, 'used_by_heroes')),
    model: getString(node, 'model_player') ?? '',
    particleFolder: getString(node, 'particle_folder') ?? '',
    image: getString(node, 'image_inventory') ?? '',
    entry,
    baseItem: getString(node, 'baseitem') === '1'
  }
}
