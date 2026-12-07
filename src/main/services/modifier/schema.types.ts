import { type VdfEntry, type VdfNode } from './vdf'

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
