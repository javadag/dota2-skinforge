import { type VdfDocument, parseVdf, getNode, isNode, materializeDeep, getString, type VdfNode } from './vdf'
import { type SchemaIndex, type SchemaItem, type StaticAssetModifierBundle } from './schema.types'
export { type SchemaItem, type StaticAssetModifierBundle, type SchemaIndex, type SlotSource } from './schema.types'
import { type RawItem, readItem, BASE_ITEM_SLOTS, readForcedDefaultSlots } from './readSchemaItems'
import { resolveSlot } from './schemaSlots'
export { resolveSlot } from './schemaSlots'
export { itemByName, defaultFor, defaultSlots, localize, personaVariantSlots, isPersonaSlot, baseSlotOfPersona } from './schemaLookups'

/** Skip portrait/visual subtrees; they are materialized only for items we rewrite. */
export function isOpaqueBlock(key: string, depth: number): boolean {
  if (depth < 2) return false
  const k = key.toLowerCase()
  return k === 'portraits' || k === 'visuals' || k === 'attributes' || k === 'tool'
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
