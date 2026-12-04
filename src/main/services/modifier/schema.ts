/**
 * Dota 2 SkinForge — typed index over the game's own items_game.txt.
 *
 * Indexes item identity and slots, per-hero default items, persona selectors and
 * variant slots, forced-default rules, and localized style names directly from the schema.
 */

import { findAll, getNode, getString, isNode, materializeDeep, parseVdf, type VdfDocument, type VdfEntry, type VdfNode } from './vdf'

/** A cosmetic or base item from the `items` block. */
export interface SchemaItem {
  id: string
  name: string
  prefab: string
  /** `item_slot` as declared by the schema; empty string when the schema omits it. */
  slot: string
  /**
   * The slot the engine actually uses: `slot` when the schema declares it, otherwise the
   * primary-weapon convention for the ~1,960 slot-less wearables. See `resolveSlot`.
   */
  resolvedSlot: string
  /** How `resolvedSlot` was determined. */
  slotSource: SlotSource
  rarity: string
  /** Heroes from `used_by_heroes` (bare names, e.g. `juggernaut`). */
  heroes: string[]
  /** `model_player`, empty when absent (common for voice/misc/visual-only pieces). */
  model: string
  particleFolder: string
  /** `image_inventory`, the icon path the UI armory uses. */
  image: string
  /**
   * Slots this item forces back to their default when it is equipped, declared through
   * `force_default_item_into_slot_index_when_equipped`. Two arcanas work by rewriting the
   * *default* weapon with their own `type model` remaps — Legion Commander's dual swords and
   * Drow's bow — and list the alternate weapon itemdefs as exceptions.
   */
  forcesDefaultSlots: string[]
  /** Item ids allowed in the forced slots despite the above (the `_exception_itemdef`s). */
  forcesDefaultExceptions: string[]
  /** The `items/<id>` entry, for span access. */
  entry: VdfEntry
}

/** A top-level `asset_modifiers/<id>` bundle referenced by an item's `static_attributes` sockets. */
export interface StaticAssetModifierBundle {
  /** Optional `file` particle folder declared on the bundle. */
  file?: string
  /** Modifier blocks inside the bundle (`asset_modifier*` or numeric `"0"`, `"1"`, ...). */
  modifiers: VdfNode[]
}

export interface SchemaIndex {
  items: Map<string, SchemaItem>
  byName: Map<string, SchemaItem>
  /** Owner (hero or non-hero category) -> slot -> default item. */
  defaults: Map<string, Map<string, SchemaItem>>
  /** Normalized localization token -> display text. */
  localization: Map<string, string>
  /**
   * Hero -> persona selector items (`prefab: wearable`, `item_slot: persona_selector`).
   * These are the real personas: each carries `type persona` plus the `entity_model`
   * that swaps the hero's body. Every persona hero has exactly one.
   */
  personaSelectors: Map<string, SchemaItem[]>
  /** Top-level `asset_modifiers/<id>` bundles referenced by `static_attributes` sockets. */
  assetModifierBundles: Map<string, StaticAssetModifierBundle>
}

/**
 * How an item's slot was decided.
 * - `declared` — the schema states `item_slot`.
 * - `prefab` — the schema implies it: `prefab: taunt` always means the `taunt` slot.
 * - `fallback` — Valve omitted it, so it is treated as the hero's primary weapon.
 * - `none` — not a wearable, so no slot is assumed.
 */
export type SlotSource = 'declared' | 'prefab' | 'fallback' | 'none'

/**
 * `baseitem` items are the default for a non-hero category. The schema declares the
 * category through `prefab`; the slot ids here are the ones `data/other_armory.json`
 * exposes, so a pick from the UI lands on the right default block.
 *
 * `announcer` is the one prefab with two defaults (normal and mega-kills), so its entries
 * are keyed by `<prefab>:<item_slot>` first and fall back to the bare prefab.
 */
const BASE_ITEM_SLOTS: Record<string, { owner: string; slot: string }> = {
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

interface RawItem extends Omit<SchemaItem, 'resolvedSlot' | 'slotSource' | 'forcesDefaultSlots' | 'forcesDefaultExceptions'> {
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

function readForcedDefaultSlots(text: string, items: Map<string, SchemaItem>): Map<string, { slots: string[]; except: string[] }> {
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

function readItem(entry: VdfEntry): RawItem | null {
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

/** Skip portrait/visual subtrees; they are materialized only for items we rewrite. */
export function isOpaqueBlock(key: string, depth: number): boolean {
  if (depth < 2) return false
  const k = key.toLowerCase()
  return k === 'portraits' || k === 'visuals' || k === 'attributes' || k === 'tool'
}

const FALLBACK_SLOT = 'weapon'

/**
 * Decide an item's slot. The schema declares `item_slot` for ~9,600 wearables; for the
 * ~1,960 where Valve omitted it we follow the convention the game itself uses: a
 * slot-less wearable is the hero's primary hand item.
 *
 * Measured over all 87 slot-less `default_item`s, every one is the hero's weapon or
 * hand item (Sven's Sword, Wind Ranger's Bow, Legion Commander's Sword, Juggernaut's
 * Weapon, Tidehunter's Anchor, Tinker's Right Arm). The same holds for the slot-less
 * set pieces we need to pair, e.g. "Blades of Voth Domosh - Swords".
 *
 * `item_type_name` was evaluated as a richer signal and deliberately rejected: its
 * vocabulary maps `#DOTA_WearableType_Sword` to `offhand_weapon` more often than to
 * `weapon`, which mis-slotted exactly the case that matters (and moved Windranger's
 * bow out of the weapon slot). The chosen source is recorded on every item so the
 * compiler can report each assumption instead of guessing silently.
 */
export function resolveSlot(item: { prefab: string; slot: string }): { slot: string; source: SlotSource } {
  if (item.slot) return { slot: item.slot, source: 'declared' }
  // A taunt only declares its slot through its prefab, and the weapon convention would mis-slot
  // all 122 of them — which matters because a mis-slotted item would be paired into the wrong
  // default item when it turns up as a set companion.
  if (item.prefab === 'taunt') return { slot: 'taunt', source: 'prefab' }
  if (item.prefab !== 'wearable' && item.prefab !== 'default_item') return { slot: '', source: 'none' }
  return { slot: FALLBACK_SLOT, source: 'fallback' }
}

export interface BuildSchemaOptions {
  /** Pre-parsed document, to avoid parsing twice. */
  document?: VdfDocument
  /** Contents of dota_english.txt, used to resolve `#Token` style names. */
  localizationText?: string
}

export function buildSchema(text: string, options: BuildSchemaOptions = {}): SchemaIndex {
  const doc = options.document ?? parseVdf(text, { opaque: isOpaqueBlock })

  // Pass 1 — read every item's scalar fields.
  const raw: RawItem[] = []
  const itemsNode = getNode(doc.root, 'items')
  if (itemsNode && !itemsNode.opaque) {
    for (const entry of itemsNode.entries) {
      const item = readItem(entry)
      if (item) raw.push(item)
    }
  }

  // Pass 2 — resolve slots, index items and defaults.
  const items = new Map<string, SchemaItem>()
  const byName = new Map<string, SchemaItem>()
  const defaults = new Map<string, Map<string, SchemaItem>>()
  const personaSelectors = new Map<string, SchemaItem[]>()

  for (const item of raw) {
    const resolved = resolveSlot(item)
    const full: SchemaItem = {
      ...item,
      resolvedSlot: resolved.slot,
      slotSource: resolved.source,
      forcesDefaultSlots: [],
      forcesDefaultExceptions: []
    }
    items.set(full.id, full)

    if (!byName.has(full.name)) byName.set(full.name, full)

    if (full.resolvedSlot === 'persona_selector' && full.prefab === 'wearable') {
      for (const hero of full.heroes) {
        const list = personaSelectors.get(hero)
        if (list) list.push(full)
        else personaSelectors.set(hero, [full])
      }
    }

    if (full.prefab === 'default_item' && full.heroes.length > 0 && full.resolvedSlot) {
      for (const hero of full.heroes) {
        if (!defaults.has(hero)) defaults.set(hero, new Map())
        defaults.get(hero)!.set(full.resolvedSlot, full)
      }
    } else if (item.baseItem) {
      const mapping = BASE_ITEM_SLOTS[`${full.prefab}:${full.slot}`] ?? BASE_ITEM_SLOTS[full.prefab]
      if (mapping) {
        if (!defaults.has(mapping.owner)) defaults.set(mapping.owner, new Map())
        const slots = defaults.get(mapping.owner)!
        // Valve marks more than one item per category as `baseitem` (an interactive versus
        // screen, "No Kill Streak Effect", ...). The block named "Default ..." is the one
        // the client falls back to when the player owns nothing, so it must win.
        const current = slots.get(mapping.slot)
        if (!current || !/^default\b/i.test(current.name)) slots.set(mapping.slot, full)
      }
    }
  }

  const whitespaceAliases = new Map<string, SchemaItem | undefined>()
  for (const item of byName.values()) {
    const name = item.name.trim()
    if (!name || byName.has(name)) continue
    whitespaceAliases.set(name, whitespaceAliases.has(name) ? undefined : item)
  }
  for (const [name, item] of whitespaceAliases) {
    if (item) byName.set(name, item)
  }

  const localization = options.localizationText ? buildLocalization(options.localizationText) : new Map<string, string>()

  // Fill in the forced-default slots for the handful of items that declare them.
  for (const [id, forced] of readForcedDefaultSlots(text, items)) {
    const item = items.get(id)
    if (item) {
      item.forcesDefaultSlots = forced.slots
      item.forcesDefaultExceptions = forced.except
    }
  }

  // Index top-level `asset_modifiers` bundles (used by older Immortals and sets that attach
  // ability icons, particles, or activities through `static_attributes` sockets instead of
  // inline `visuals`, e.g. Gyrocopter's Atomic Ray Thrusters).
  const assetModifierBundles = new Map<string, StaticAssetModifierBundle>()
  const assetModifiersNode = getNode(doc.root, 'asset_modifiers')
  if (assetModifiersNode && !assetModifiersNode.opaque) {
    for (const entry of assetModifiersNode.entries) {
      if (!isNode(entry.value)) continue
      materializeDeep(text, entry.value)
      const file = getString(entry.value, 'file')
      const modifiers: VdfNode[] = []
      for (const child of entry.value.entries) {
        if (isNode(child.value) && getString(child.value, 'type')) {
          modifiers.push(child.value)
        }
      }
      if (modifiers.length || file) {
        assetModifierBundles.set(entry.key, { file, modifiers })
      }
    }
  }

  return { items, byName, defaults, localization, personaSelectors, assetModifierBundles }
}

function buildLocalization(text: string): Map<string, string> {
  const out = new Map<string, string>()
  const doc = parseVdf(text)
  const tokens = getNode(doc.root, 'Tokens')
  if (!tokens || tokens.opaque) return out
  for (const entry of tokens.entries) {
    if (!isNode(entry.value)) {
      out.set(entry.key, entry.value)
      const lower = entry.key.toLowerCase()
      if (!out.has(lower)) out.set(lower, entry.value)
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** Prefer Valve's exact name, then an unambiguous whitespace-normalized alias. */
export function itemByName(schema: SchemaIndex, name: string): SchemaItem | undefined {
  return schema.byName.get(name) ?? schema.byName.get(name.trim())
}

export function defaultFor(schema: SchemaIndex, owner: string, slot: string): SchemaItem | undefined {
  return schema.defaults.get(owner)?.get(slot)
}

export function defaultSlots(schema: SchemaIndex, owner: string): string[] {
  return [...(schema.defaults.get(owner)?.keys() ?? [])]
}

/**
 * Turn a localization key into something readable, for the handful of tokens the
 * localization file does not define. The schema also contains typos such as the
 * double-hashed `##DOTA_Item_Frightful_Revelries_1`, so leading hashes are stripped
 * wholesale rather than one at a time.
 */
function prettifyToken(key: string): string {
  const cleaned = key
    .replace(/^(?:DOTA)_+/i, '')
    .replace(/^(?:Item|Style|Set|WearableType|Collection)_/i, '')
    .replace(/_\d+$/, '')
    .replace(/_/g, ' ')
    .trim()
  return cleaned || key
}

/** Resolve a `#Token` display name, falling back to a readable form of the key. */
export function localize(schema: SchemaIndex, token: string | undefined): string | undefined {
  if (!token) return undefined
  if (!token.startsWith('#')) return token
  const key = token.replace(/^#+/, '')
  return schema.localization.get(key) ?? schema.localization.get(key.toLowerCase()) ?? prettifyToken(key)
}

/**
 * Persona default slots whose stripped stem (`_persona_N` removed) differs from the
 * base hero's default wearable slot in `items_game.txt`.
 */
const PERSONA_BASE_SLOT_BRIDGES: Record<string, Record<string, string>> = {
  crystal_maiden: { tail: 'back', armor: 'shoulder', misc: 'weapon' },
  dragon_knight: { armor: 'shoulder' },
  invoker: { armor: 'belt' },
  legion_commander: { misc: 'arms' },
  mirana: { armor: 'shoulder' },
  phantom_assassin: { armor: 'shoulder', legs: 'belt' },
  pudge: { armor: 'back' }
}

/**
 * Slots a persona re-skins: `head_persona_1` -> the item for `head`.
 *
 * Gated on the hero having a `persona_selector` default, which is what actually marks a
 * hero as having a persona. A handful of heroes carry stray `*_persona_1` items with no
 * selector (Clockwerk, Timbersaw, Terrorblade, Ember Spirit, Underlord, Muerta); those
 * are not personas and must not be treated as such.
 */
export function personaVariantSlots(schema: SchemaIndex, hero: string): Map<string, SchemaItem> {
  const out = new Map<string, SchemaItem>()
  const slots = schema.defaults.get(hero)
  if (!slots || !slots.has('persona_selector')) return out
  const bridges = PERSONA_BASE_SLOT_BRIDGES[hero]
  for (const [slot, item] of slots) {
    const match = /^(.*)_persona_\d+$/.exec(slot)
    if (!match) continue
    const stem = match[1]
    const targetSlot = slots.has(stem) ? stem : (bridges?.[stem] ?? stem)
    out.set(targetSlot, item)
  }
  return out
}

export function isPersonaSlot(slot: string): boolean {
  return slot === 'persona_selector' || /_persona_\d+$/.test(slot)
}

/** The base slot a persona variant slot belongs to, if any. */
export function baseSlotOfPersona(slot: string): string | undefined {
  return /^(.*)_persona_\d+$/.exec(slot)?.[1]
}
