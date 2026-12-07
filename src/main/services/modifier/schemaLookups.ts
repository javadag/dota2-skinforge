import { type SchemaIndex, type SchemaItem } from './schema.types'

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
