import { type SchemaIndex } from './schema'
import { type VdfNode, setEntry, getString, getNode, isNode, cloneNode } from './vdf'
import { modelForStyle, extraModelPlayers } from './visualStyles'
import { assetModifiers } from './assetModifiers'
import { staticSocketModifiers, flattenVisuals } from './visualModifiers'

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
  for (const { key, model: extraModel } of extraModelPlayers(cosmetic)) {
    setEntry(target, key, extraModel)
  }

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

/** Hide a slot by pointing its model (and any alternate-form models) at the null prop. */
export function applyHide(target: VdfNode): void {
  setEntry(target, 'model_player', NULL_MODEL)
  for (const { key } of extraModelPlayers(target)) {
    setEntry(target, key, NULL_MODEL)
  }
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
