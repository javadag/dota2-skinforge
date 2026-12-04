/**
 * Dota 2 SkinForge — schema compiler.
 *
 * Parses items_game.txt into a span-preserving tree, builds the schema index, resolves a
 * plan, then rewrites only the item blocks that change. Each touched item is cloned,
 * mutated and re-serialized over its own span, so untouched bytes are copied verbatim
 * and overlapping edits are impossible.
 *
 * The output is re-parsed before it is handed back: a structural failure fails the
 * install instead of shipping a corrupt schema to the game.
 */

import {
  applySplices,
  cloneNode,
  detectEol,
  getNode,
  getString,
  isNode,
  materializeDeep,
  parseVdf,
  removeKey,
  setEntry,
  spliceNode,
  type VdfDocument,
  type VdfNode
} from './vdf'
import { buildSchema, defaultFor, defaultSlots, isOpaqueBlock, isPersonaSlot, type SchemaIndex, type SchemaItem } from './schema'
import { buildPlan, type CustomizationsMap, type PatchReason as PlanPatchReason, type SkippedSelection } from './plan'
import {
  applyHide,
  applyVisuals,
  assetModifiers,
  flattenVisuals,
  mergeAssetModifiers,
  modelForStyle,
  NULL_MODEL,
  staticSocketModifiers
} from './visuals'
import { baseModelForEntityAsset } from './heroBaseModels'

export type PatchReason = PlanPatchReason | 'hero-model-anchor' | 'model-swap'

/**
 * A cosmetic whose model is delivered by replacing a file the client already loads,
 * instead of by pointing an item block at a new model path.
 *
 * `items_game` cannot be trusted to introduce a model path for a slot the player does
 * not really own: the client only precaches the hero's own default model paths, so a
 * remapped `model_player` renders on the first spawn and falls back to the ERROR model
 * once the match is reloaded. Writing the cosmetic's bytes to the vanilla path keeps the
 * schema untouched and always resolves.
 */
export interface ModelSwap {
  hero: string
  slot: string
  itemName: string
  /** Vanilla model path from the target default item — the path the client precaches. */
  destModel: string
  /** Valve's model file to place at `destModel`. */
  sourceModel: string
}

export interface AppliedPatch {
  hero: string
  slot: string
  itemName: string
  targetId: string
  reason: PatchReason
  style: number
}

export interface EntityModelOverride {
  hero: string
  baseModel: string
  overrideModel: string
}

export interface CompileReport {
  patchedCount: number
  /** Distinct items_game.txt item blocks rewritten. */
  itemsTouched: number
  applied: AppliedPatch[]
  warnings: string[]
  skipped: SkippedSelection[]
  validation: ValidationResult
  entityModelOverrides: EntityModelOverride[]
  /** Cosmetic models that must be copied onto a vanilla model path in the pack. */
  modelSwaps: ModelSwap[]
}

export interface ValidationResult {
  ok: boolean
  itemCountBefore: number
  itemCountAfter: number
  errors: string[]
}

export interface CompileResult {
  content: string
  report: CompileReport
}

export interface CompileOptions {
  /** Pre-parsed VDF document to avoid parsing the ~50 MB `items_game.txt` twice. */
  document?: VdfDocument
  /** Pre-built schema index matching `document`. */
  schema?: SchemaIndex
  /** Contents of dota_english.txt, so style names resolve to readable labels. */
  localizationText?: string
  /**
   * Item ids whose model files are replaced on disk by an asset overlay. Their body swap
   * needs no `entity_model` anchor: the client loads the arcana body from the hero's own
   * model path, which the overlay already overwrites.
   */
  overlayIds?: Iterable<number | string>
  personaSlotsOnlyIds?: Iterable<number | string>
}

function countItemBlocks(doc: VdfDocument): number {
  const items = getNode(doc.root, 'items')
  return items && !items.opaque ? items.entries.length : 0
}

/** Ensure `visuals.skip_model_combine = "1"` is set on a wearable so standalone models survive reconnects. */
function ensureSkipModelCombine(node: VdfNode): void {
  let vis = getNode(node, 'visuals')
  if (!vis) {
    vis = { entries: [], start: 0, end: 0 }
    setEntry(node, 'visuals', vis)
  }
  setEntry(vis, 'skip_model_combine', '1')
}

/**
 * Apply every requested cosmetic to the schema text.
 *
 * @param source raw `items_game.txt`
 */
export function compileItemsGame(
  source: string,
  equipped: Record<string, Record<string, string>> = {},
  customizations: CustomizationsMap = {},
  options: CompileOptions = {}
): CompileResult {
  const doc = options.document ?? parseVdf(source, { opaque: isOpaqueBlock })
  const schema = options.schema ?? buildSchema(source, { document: doc, localizationText: options.localizationText })
  const plan = buildPlan(schema, equipped, customizations, {
    overlayIds: options.overlayIds,
    personaSlotsOnlyIds: options.personaSlotsOnlyIds
  })

  // Group by target item: a shared default item (e.g. the all-heroes pet) may be
  // targeted by more than one hero, and a single item must produce a single splice.
  const byTarget = new Map<string, typeof plan.patches>()
  for (const patch of plan.patches) {
    const list = byTarget.get(patch.defaultItem.id)
    if (list) list.push(patch)
    else byTarget.set(patch.defaultItem.id, [patch])
  }

  const warnings = [...plan.warnings]
  const applied: AppliedPatch[] = []
  const splices = []
  const expectedModel = new Map<string, string | null>()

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
  const overlayIds = new Set([...(options.overlayIds ?? [])].map(String))
  for (const patch of plan.patches) {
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

  for (const targetId of anchorModifiers.keys()) {
    if (!byTarget.has(targetId)) byTarget.set(targetId, [])
  }

  const heroModelRemaps = new Map<string, Map<string, string>>()
  for (const patch of plan.patches) {
    if (!patch.cosmetic) continue
    const cosmeticNode = patch.cosmetic.entry.value
    if (typeof cosmeticNode === 'string') continue
    materializeDeep(source, cosmeticNode)
    const visuals = getNode(cosmeticNode, 'visuals')
    if (!visuals || visuals.opaque) continue
    const flattened = flattenVisuals(schema, visuals, patch.style)
    for (const entry of assetModifiers(flattened)) {
      if (!isNode(entry.value)) continue
      if (getString(entry.value, 'type') === 'model') {
        const asset = getString(entry.value, 'asset')
        const modifier = getString(entry.value, 'modifier')
        if (asset && modifier) {
          let map = heroModelRemaps.get(patch.hero)
          if (!map) {
            map = new Map()
            heroModelRemaps.set(patch.hero, map)
          }
          map.set(asset.toLowerCase(), modifier)
        }
      }
    }
  }

  const overlayHeroes = new Set(plan.patches.filter((p) => p.cosmetic && overlayIds.has(String(p.cosmetic.id))).map((p) => p.hero))
  const modelSwaps: ModelSwap[] = []

  for (const [targetId, patches] of byTarget) {
    const target = patches[0]?.defaultItem ?? anchorModifiers.get(targetId)!.target
    const targetNode = target.entry.value
    if (typeof targetNode === 'string') continue
    materializeDeep(source, targetNode)
    const clone = cloneNode(targetNode)
    const vanillaModel = getString(targetNode, 'model_player')
    // A pick that carries no effects leaves the block byte-identical to Valve's; only
    // effects, an anchor or a hide give a reason to splice at all.
    let touched = false

    for (const patch of patches) {
      if (patch.cosmetic === null) {
        applyHide(clone)
        expectedModel.set(targetId, NULL_MODEL)
        touched = true
      } else {
        const cosmeticNode = patch.cosmetic.entry.value
        if (typeof cosmeticNode === 'string') continue
        materializeDeep(source, cosmeticNode)
        const selectedModel = modelForStyle(cosmeticNode, patch.style)
        let cosmeticModel = selectedModel
        const remaps = heroModelRemaps.get(patch.hero)
        if (cosmeticModel && remaps) {
          const remapped = remaps.get(cosmeticModel.toLowerCase())
          if (remapped) cosmeticModel = remapped
        }
        const heroHasOverlay = overlayHeroes.has(patch.hero)
        if (patch.defaultItem.id === patch.cosmetic.id) {
          // Global loadout categories with no Valve baseitem (`ancient`, `tormentor`) work by
          // marking the chosen item itself as `baseitem = 1` and flattening its style visuals.
          setEntry(clone, 'baseitem', '1')
          removeKey(clone, 'expiration_date')
          if (selectedModel && selectedModel !== vanillaModel) {
            setEntry(clone, 'model_player', selectedModel)
          }
          const visuals = getNode(cosmeticNode, 'visuals')
          if (visuals && !visuals.opaque) {
            const flattened = flattenVisuals(schema, visuals, patch.style)
            if (flattened.entries.length) {
              setEntry(clone, 'visuals', flattened)
            }
          }
          expectedModel.set(targetId, selectedModel || null)
          touched = true
        } else if (
          (patch.reason === 'requested' || (patch.reason === 'persona-piece' && heroHasOverlay)) &&
          vanillaModel &&
          cosmeticModel
        ) {
          // Deliver the model by replacing the vanilla file (see ModelSwap). The block
          // keeps Valve's `model_player`, so the client never has to load a new path.
          if (patch.reason === 'requested' && vanillaModel.toLowerCase() !== cosmeticModel.toLowerCase()) {
            modelSwaps.push({
              hero: patch.hero,
              slot: patch.slot,
              itemName: patch.cosmetic.name,
              destModel: vanillaModel,
              sourceModel: cosmeticModel
            })
          }
          const staticSocket = staticSocketModifiers(schema, cosmeticNode)
          const particles = getString(cosmeticNode, 'particle_folder') ?? staticSocket.particleFolder
          if (particles !== undefined) {
            setEntry(clone, 'particle_folder', particles)
            touched = true
          }
          // Carry the cosmetic's effects onto the vanilla block the way Valve's own default
          // items carry theirs. `skip_model_combine` in particular has to survive: without
          // it the client merges a standalone model into the hero's combined body, and the
          // body fails to load on the next reconnect (ERROR model at the hero's feet).
          const visuals = getNode(cosmeticNode, 'visuals')
          if (visuals && !visuals.opaque) {
            const flattened = flattenVisuals(schema, visuals, patch.style)
            if (flattened.entries.length) {
              setEntry(clone, 'visuals', flattened)
              touched = true
            }
          }
          if (staticSocket.modifiers.length) {
            mergeAssetModifiers(clone, staticSocket.modifiers)
            touched = true
          }
          if (heroHasOverlay && !['weapon', 'offhand_weapon'].includes(patch.slot)) {
            ensureSkipModelCombine(clone)
            touched = true
          }
          expectedModel.set(targetId, vanillaModel)
        } else {
          applyVisuals(schema, clone, cosmeticNode, patch.style)
          if (!vanillaModel) {
            // For slots with no vanilla model (e.g. Legion Commander's legs item 662), the server
            // never allocates a network entity. If the client reconnects, the custom leg entity is
            // dropped. Never apply `bodygroup_visibility` here so the hero's built-in legs remain
            // visible on reconnect instead of turning completely invisible.
            const vis = getNode(clone, 'visuals')
            if (vis && !vis.opaque) {
              vis.entries = vis.entries.filter((entry) => {
                if (!isNode(entry.value)) return true
                return getString(entry.value, 'type') !== 'bodygroup_visibility'
              })
            }
          }
          if (heroHasOverlay && !['weapon', 'offhand_weapon'].includes(patch.slot)) {
            ensureSkipModelCombine(clone)
          }
          expectedModel.set(targetId, selectedModel || null)
          touched = true
        }
      }
      applied.push({
        hero: patch.hero,
        slot: patch.slot,
        itemName: patch.cosmetic ? patch.cosmetic.name : '(hidden)',
        targetId,
        reason: patch.reason === 'requested' && vanillaModel && patch.defaultItem.id !== patch.cosmetic?.id ? 'model-swap' : patch.reason,
        style: patch.style
      })
    }

    const anchor = anchorModifiers.get(targetId)
    if (anchor) {
      mergeAssetModifiers(clone, anchor.modifiers)
      applied.push({
        hero: anchor.hero,
        slot: target.resolvedSlot,
        itemName: `${anchor.modifiers.length} hero-model modifier(s)`,
        targetId,
        reason: 'hero-model-anchor',
        style: 0
      })
      touched = true
    }

    if (touched) splices.push(spliceNode(clone, detectEol(source), 2))
  }

  const content = applySplices(source, splices)
  const validation = validate(content, doc, expectedModel, warnings)

  return {
    content,
    report: {
      patchedCount: applied.filter((entry) => entry.reason !== 'hero-model-anchor').length,
      itemsTouched: splices.length,
      applied,
      warnings,
      skipped: plan.skipped,
      validation,
      entityModelOverrides,
      modelSwaps
    }
  }
}

/**
 * Re-parse the generated schema and confirm it is still structurally sound and that
 * every rewritten item actually carries the expected model. A failure here aborts the
 * install rather than shipping a corrupt `items_game.txt`.
 */
function validate(content: string, before: VdfDocument, expectedModel: Map<string, string | null>, warnings: string[]): ValidationResult {
  const errors: string[] = []
  const itemCountBefore = countItemBlocks(before)

  let after: VdfDocument
  try {
    after = parseVdf(content, { opaque: isOpaqueBlock })
  } catch (error) {
    return {
      ok: false,
      itemCountBefore,
      itemCountAfter: 0,
      errors: [`Generated schema is not valid VDF: ${error instanceof Error ? error.message : String(error)}`]
    }
  }

  const itemCountAfter = countItemBlocks(after)
  if (itemCountAfter !== itemCountBefore) {
    errors.push(`Item block count changed: ${itemCountBefore} -> ${itemCountAfter}`)
  }

  const itemsNode = getNode(after.root, 'items')

  for (const [id, model] of expectedModel) {
    const entry = itemsNode && !itemsNode.opaque ? itemsNode.entries.find((candidate) => candidate.key === id) : undefined
    if (!entry || typeof entry.value === 'string') {
      errors.push(`Item ${id} is missing from the generated schema`)
      continue
    }
    materializeDeep(content, entry.value)
    const actual = getString(entry.value, 'model_player') ?? null
    if (model !== null && actual !== model) {
      errors.push(`Item ${id}: expected model_player "${model}" but found "${actual ?? '(none)'}"`)
    }
  }

  if (errors.length > 0) warnings.push(...errors)
  return { ok: errors.length === 0, itemCountBefore, itemCountAfter, errors }
}
