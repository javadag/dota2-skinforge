import type { EntityModelOverride, PatchReason } from './compile.types'
import { baseModelForEntityAsset } from './heroBaseModels'
import type { PlannedPatch } from './plan'
import { defaultFor, defaultSlots, isPersonaSlot, type SchemaIndex, type SchemaItem } from './schema'
import { getNode, getString, isNode, materializeDeep, type VdfNode } from './vdf'
import { assetModifiers, flattenVisuals } from './visuals'

export function resolveModelAnchors(
  source: string,
  schema: SchemaIndex,
  patches: PlannedPatch[],
  overlayIds: ReadonlySet<string>,
  warnings: string[]
) {
  // Hero-model anchors.
  //
  // An arcana whose item_slot is `hero_base` declares its body *only* through an
  // `entity_model` modifier: no `hero_base` item in the schema has a `model_player`
  // (verified across every hero), so there is no model to swap in by the usual route.
  // And `hero_base` is not a loadout slot the client resolves, so the modifier has to be
  // mirrored onto wearable default items.
  //
  // Mirroring onto a single preferred slot (head, then back, then weapon) is not enough:
  // it silently does nothing when the player already has that slot occupied — which is
  // exactly the case for someone who owns the arcana, because its own set includes a head
  // piece that sits in the head slot. So the swap is mirrored onto *every* wearable
  // default item that renders a model. The modifier is idempotent and duplicates are
  // deduplicated, so whichever slot the player leaves empty carries the body swap, and
  // slots they have occupied simply ignore it.
  const anchorModifiers = new Map<string, { target: SchemaItem; modifiers: VdfNode[]; hero: string }>()
  const swapModifiers = new Map<string, Array<{ node: VdfNode; reason: PatchReason; baseModel: string }>>()
  for (const patch of patches) {
    if (!patch.cosmetic) continue
    // A picked arcana or persona whose files are overlaid replaces the hero's own model on disk, so
    // mirroring its `entity_model` swap onto wearables would only add blocks Valve never
    // writes — and a second, redundant body swap.
    if ((patch.reason === 'requested' || patch.reason === 'persona-activation') && overlayIds.has(String(patch.cosmetic.id))) continue
    const cosmeticNode = patch.cosmetic.entry.value
    if (typeof cosmeticNode === 'string') continue
    materializeDeep(source, cosmeticNode)
    const visuals = getNode(cosmeticNode, 'visuals')
    if (!visuals) continue
    // Flatten to the selected style first: an arcana declares one body swap per style,
    // and only the chosen one may be mirrored onto the anchors.
    const flattened = visuals.opaque ? undefined : flattenVisuals(schema, visuals, patch.style)
    if (!flattened) continue
    const entries: Array<{ node: VdfNode; reason: PatchReason; baseModel: string }> = []
    for (const entry of assetModifiers(flattened)) {
      if (!isNode(entry.value) || getString(entry.value, 'type') !== 'entity_model') continue
      const asset = getString(entry.value, 'asset')
      if (!asset) continue
      const baseModel = baseModelForEntityAsset(patch.hero, asset)
      if (!baseModel) continue
      entries.push({ node: entry.value, reason: patch.reason, baseModel })
    }
    if (entries.length === 0) continue
    const list = swapModifiers.get(patch.hero)
    if (list) list.push(...entries)
    else swapModifiers.set(patch.hero, entries)
  }

  for (const [hero, entries] of swapModifiers) {
    let anchored = 0
    const modifiers = entries.map((e) => e.node)
    for (const slot of defaultSlots(schema, hero)) {
      // `hero_base` is the item that already carries the swap and is never resolved;
      // persona slots belong to the persona machinery.
      if (slot === 'hero_base' || isPersonaSlot(slot)) continue
      const item = defaultFor(schema, hero, slot)
      if (!item?.model) continue
      const existing = anchorModifiers.get(item.id)
      if (existing) existing.modifiers.push(...modifiers)
      else anchorModifiers.set(item.id, { target: item, modifiers: [...modifiers], hero })
      anchored++
    }
    if (anchored === 0) {
      warnings.push(`${hero}: the body swap could not be anchored to a wearable slot, so the arcana model may not appear.`)
    }
  }

  // Build entity model overrides for root entity model packaging in VPK.
  // When an Arcana or Persona carries an `entity_model` swap, the client engine loads the
  // hero's root entity model from `models/heroes/<hero>/<hero>.vmdl`. Swapping the actual
  // compiled `.vmdl_c` in the mod VPK ensures the Arcana/Persona body and face are rendered
  // seamlessly without vanilla hero face/body clipping, and prevents missing parts/ERROR models on reconnect.
  const entityModelOverrides: EntityModelOverride[] = []
  for (const [hero, entries] of swapModifiers) {
    const byBaseModel = new Map<string, Array<{ node: VdfNode; reason: PatchReason; baseModel: string }>>()
    for (const entry of entries) {
      const list = byBaseModel.get(entry.baseModel)
      if (list) list.push(entry)
      else byBaseModel.set(entry.baseModel, [entry])
    }
    for (const [baseModel, group] of byBaseModel) {
      const personaEntry = group.find((e) => e.reason === 'persona-activation')
      const chosen = personaEntry ?? group[group.length - 1]
      const overrideModel = chosen ? getString(chosen.node, 'modifier') : undefined
      if (overrideModel) {
        entityModelOverrides.push({
          hero,
          baseModel,
          overrideModel
        })
      }
    }
  }

  return { anchorModifiers, entityModelOverrides }
}
