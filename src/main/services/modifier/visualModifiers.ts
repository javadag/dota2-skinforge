import { type SchemaIndex } from './schema'
import { type VdfNode, isNode, cloneNode, getString, setEntry, getNode } from './vdf'
import { styleIndexOf, styleOptions } from './visualStyles'

import { assetModifiers, isAssetModifierKey } from './assetModifiers'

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
    // Valve writes static sockets either as a `{ "value" "..." }` block or as a flat string
    // (e.g. TI5 Immortals like Sufferwood Sapling and Jewel of Aeons).
    const rawValue = typeof attr.value === 'string' ? attr.value : getString(attr.value, 'value')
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
