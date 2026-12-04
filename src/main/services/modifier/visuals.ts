/**
 * Dota 2 SkinForge — structural `visuals` / `portraits` transforms.
 *
 * Everything here works on parsed nodes rather than text. Style flattening is a filter
 * over `asset_modifier` entries plus removal of the `style` key, and portraits merge
 * per sub-key, so nothing depends on braces, indentation or key order.
 */

import { localize, type SchemaIndex } from './schema'
import { cloneNode, getNode, getString, isNode, setEntry, type VdfEntry, type VdfNode } from './vdf'

export interface StyleOption {
  index: number
  /** Localized display name, when the schema or localization provides one. */
  name: string
  token?: string
  skin?: number
}

/** `asset_modifier`, `asset_modifier0`, `asset_modifier1`, ... */
export function isAssetModifierKey(key: string): boolean {
  return key.toLowerCase().startsWith('asset_modifier')
}

export function assetModifiers(node: VdfNode | undefined): VdfEntry[] {
  if (!node || node.opaque) return []
  return node.entries.filter((entry) => isAssetModifierKey(entry.key) && isNode(entry.value))
}

function styleIndexOf(entry: VdfEntry): number | undefined {
  if (!isNode(entry.value)) return undefined
  const raw = getString(entry.value, 'style')
  if (raw === undefined) return undefined
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * Available styles for an item, from `visuals.styles` where present and otherwise from
 * the distinct `style` tags on its `asset_modifier` entries. Names come from the
 * schema's own localization tokens (`#DOTA_Style_...`), which resolve through
 * dota_english.txt.
 */
export function styleOptions(schema: SchemaIndex, visuals: VdfNode | undefined, options?: { excludeHidden?: boolean }): StyleOption[] {
  if (!visuals || visuals.opaque) return []
  // Valve marks engine-driven auto-styles (e.g. Rubick Arcana win-counter tiers,
  // Lifestealer Rage, Troll stance) with `hide_styles_from_ui "1"` because they
  // are not user-selectable styles.
  if (options?.excludeHidden && getString(visuals, 'hide_styles_from_ui') === '1') return []
  const byIndex = new Map<number, StyleOption>()

  const stylesNode = getNode(visuals, 'styles')
  if (stylesNode && !stylesNode.opaque) {
    for (const entry of stylesNode.entries) {
      const index = Number.parseInt(entry.key, 10)
      if (!Number.isFinite(index) || !isNode(entry.value)) continue
      const token = getString(entry.value, 'name')
      const skinRaw = getString(entry.value, 'skin')
      const skin = skinRaw === undefined ? undefined : Number.parseInt(skinRaw, 10)
      byIndex.set(index, {
        index,
        token,
        name: localize(schema, token) ?? `Style ${index + 1}`,
        skin: Number.isFinite(skin) ? skin : undefined
      })
    }
  }

  for (const entry of assetModifiers(visuals)) {
    const index = styleIndexOf(entry)
    if (index === undefined || byIndex.has(index)) continue
    byIndex.set(index, { index, name: `Style ${index + 1}` })
  }

  return [...byIndex.values()].sort((a, b) => a.index - b.index)
}

/**
 * Produce an unconditional copy of a `visuals` block for one style: keep modifiers that
 * are style-less or match the target, drop the `style` key so the client applies them,
 * and drop the `styles` table (it describes item instancing, not a base model).
 */
export function flattenVisuals(schema: SchemaIndex, visuals: VdfNode, targetStyle: number): VdfNode {
  const out = cloneNode(visuals)

  // `styles` and `alternate_icons` describe how the *shop* presents an item's style
  // variants; a default item has no style picker, so they carry no meaning there.
  out.entries = out.entries.filter((entry) => {
    const key = entry.key.toLowerCase()
    return !key.startsWith('styles') && key !== 'alternate_icons'
  })
  out.entries = out.entries.filter((entry) => {
    if (!isAssetModifierKey(entry.key)) return true
    const index = styleIndexOf(entry)
    return index === undefined || index === targetStyle
  })

  // `named_value` entries describe the behaviour of an *equipped* item instance: slot
  // forcing, gestures, high-five level. A default item is never equipped, so they are
  // meaningless there — and `force_default_item_into_slot_index_when_equipped` in
  // particular makes the client believe the default item is claiming a slot, which is the
  // condition behind the armory's "conflicting items were equipped" message.
  out.entries = out.entries.filter((entry) => {
    if (!isAssetModifierKey(entry.key) || !isNode(entry.value)) return true
    return getString(entry.value, 'type') !== 'named_value'
  })

  for (const entry of out.entries) {
    if (!isAssetModifierKey(entry.key) || !isNode(entry.value)) continue
    entry.value.entries = entry.value.entries.filter((child) => {
      const key = child.key.toLowerCase()
      // `style` only means something on an item that has styles; `apply_when_equipped_*`
      // only means something on an item that is equipped in that slot. A default item is
      // neither, so both would gate the modifier on a condition that never comes true.
      return key !== 'style' && !key.startsWith('apply_when_equipped')
    })
  }

  // If the style declares a skin, set `skin` on `visuals` (what Dota 2 reads for
  // standalone/uncombined wearables) and ensure a `model_skin` modifier is present too.
  // Skin 0 is what the model draws by default, so carrying it over would rewrite the block
  // for nothing.
  const option = styleOptions(schema, visuals).find((style) => style.index === targetStyle)
  if (option?.skin !== undefined && option.skin !== 0) {
    setEntry(out, 'skin', String(option.skin))
    const hasModelSkin = assetModifiers(out).some((entry) => isNode(entry.value) && getString(entry.value, 'type') === 'model_skin')
    if (!hasModelSkin) {
      out.entries.push({
        key: 'asset_modifier',
        value: {
          entries: [
            { key: 'type', value: 'model_skin', keyStart: 0, keyEnd: 0, valueStart: 0, valueEnd: 0 },
            { key: 'skin', value: String(option.skin), keyStart: 0, keyEnd: 0, valueStart: 0, valueEnd: 0 }
          ],
          start: 0,
          end: 0
        },
        keyStart: 0,
        keyEnd: 0,
        valueStart: 0,
        valueEnd: 0
      })
    }
  }

  return out
}

/**
 * Resolve modifiers attached to an item via `static_attributes` sockets
 * (e.g. `socket { ... } asset_modifier: 160` on TI5 Immortals like Atomic Ray Thrusters).
 *
 * When a cosmetic is compiled onto a hero's default item block, `static_attributes` sockets
 * are never instantiated because default items have no equipped inventory instance — so
 * these modifiers must be folded into `visuals` with `style` / `apply_when_equipped_*`
 * gates stripped.
 */
export function staticSocketModifiers(schema: SchemaIndex, cosmetic: VdfNode): { modifiers: VdfNode[]; particleFolder?: string } {
  const staticAttrs = getNode(cosmetic, 'static_attributes')
  if (!staticAttrs || staticAttrs.opaque) return { modifiers: [] }
  const modifiers: VdfNode[] = []
  let particleFolder: string | undefined
  for (const attr of staticAttrs.entries) {
    if (!isNode(attr.value)) continue
    const rawValue = getString(attr.value, 'value')
    if (!rawValue) continue
    for (const match of rawValue.matchAll(/asset_modifier:\s*(\d+)/gi)) {
      const bundle = schema.assetModifierBundles.get(match[1])
      if (!bundle) continue
      if (!particleFolder && bundle.file) particleFolder = bundle.file
      for (const mod of bundle.modifiers) {
        const cloned = cloneNode(mod)
        cloned.entries = cloned.entries.filter((child) => {
          const key = child.key.toLowerCase()
          return key !== 'style' && !key.startsWith('apply_when_equipped')
        })
        modifiers.push(cloned)
      }
    }
  }
  return { modifiers, particleFolder }
}

export function modelForStyle(cosmetic: VdfNode, style: number): string | undefined {
  const styles = getNode(getNode(cosmetic, 'visuals'), 'styles')
  return getString(getNode(styles, String(style)), 'model_player') || getString(cosmetic, 'model_player')
}

/**
 * Copy a cosmetic's visual identity onto a target default item:
 * `model_player`, `particle_folder`, the whole `visuals` block (style-flattened), and
 * `portraits` merged per sub-key so a cosmetic that only supplies `icon` keeps the
 * default item's in-game `game` camera.
 *
 * Both nodes must already be deep-materialized, and `target` must be a clone.
 */
export function applyVisuals(schema: SchemaIndex, target: VdfNode, cosmetic: VdfNode, targetStyle: number): void {
  if (target.opaque || cosmetic.opaque) {
    throw new Error('applyVisuals requires deep-materialized nodes; call materializeDeep first')
  }

  const model = modelForStyle(cosmetic, targetStyle)
  if (model !== undefined) setEntry(target, 'model_player', model)

  const staticSocket = staticSocketModifiers(schema, cosmetic)
  const particles = getString(cosmetic, 'particle_folder') ?? staticSocket.particleFolder
  if (particles !== undefined) setEntry(target, 'particle_folder', particles)

  const visuals = getNode(cosmetic, 'visuals')
  if (visuals) {
    if (visuals.opaque) throw new Error('applyVisuals requires a materialized visuals block')
    setEntry(target, 'visuals', flattenVisuals(schema, visuals, targetStyle))
  }
  if (staticSocket.modifiers.length) {
    mergeAssetModifiers(target, staticSocket.modifiers)
  }

  const portraits = getNode(cosmetic, 'portraits')
  if (portraits) {
    if (portraits.opaque) throw new Error('applyVisuals requires a materialized portraits block')
    mergePortraits(target, portraits)
  }
}

/** Merge `portraits` sub-blocks (`icon`, `game`, ...) into the target. */
function mergePortraits(target: VdfNode, incoming: VdfNode): void {
  let existing = getNode(target, 'portraits')
  if (!existing) {
    existing = { entries: [], start: 0, end: 0 }
    setEntry(target, 'portraits', existing)
  }
  if (existing.opaque) return
  for (const entry of incoming.entries) {
    const current = existing.entries.find((candidate) => candidate.key.toLowerCase() === entry.key.toLowerCase())
    const value = isNode(entry.value) ? cloneNode(entry.value) : entry.value
    if (current) current.value = value
    else existing.entries.push({ ...entry, value })
  }
}

export const NULL_MODEL = 'models/props_nature/prop_null.vmdl'

/** Hide a slot by pointing its model at the null prop. */
export function applyHide(target: VdfNode): void {
  setEntry(target, 'model_player', NULL_MODEL)
}

/** Signature used to recognise an already-present modifier. */
function modifierSignature(modifier: VdfNode): string {
  return ['type', 'asset', 'modifier', 'style', 'skin', 'control_point_number', 'attachment', 'attach_type']
    .map((key) => getString(modifier, key) ?? '')
    .join('|')
}

/**
 * Ensure a target carries the given `asset_modifier` blocks, adding only those that are
 * not already present. Used for the hero-model anchor: the `entity_model` modifier that
 * swaps a hero's whole model is declared on an arcana's `hero_base` item, and `hero_base`
 * is not a loadout slot the client resolves, so the same modifier has to also live on a
 * wearable the hero actually has.
 */
export function mergeAssetModifiers(target: VdfNode, modifiers: VdfNode[]): void {
  if (modifiers.length === 0 || target.opaque) return

  let visuals = getNode(target, 'visuals')
  if (!visuals) {
    visuals = { entries: [], start: 0, end: 0 }
    setEntry(target, 'visuals', visuals)
  }
  if (visuals.opaque) throw new Error('mergeAssetModifiers requires a materialized visuals block')

  const existing = new Set(assetModifiers(visuals).map((entry) => (isNode(entry.value) ? modifierSignature(entry.value) : '')))
  for (const modifier of modifiers) {
    const signature = modifierSignature(modifier)
    if (existing.has(signature)) continue
    existing.add(signature)
    visuals.entries.push({
      key: 'asset_modifier',
      value: cloneNode(modifier),
      keyStart: 0,
      keyEnd: 0,
      valueStart: 0,
      valueEnd: 0
    })
  }
}
