import type { AppliedPatch, ModelSwap } from './compile.types'
import type { PlannedPatch } from './plan'
import type { resolveModelAnchors } from './resolveModelAnchors'
import type { SchemaIndex } from './schema'
import { cloneNode, detectEol, getNode, getString, isNode, materializeDeep, removeKey, setEntry, spliceNode, type VdfNode } from './vdf'
import { applyHide, applyVisuals, flattenVisuals, mergeAssetModifiers, modelForStyle, NULL_MODEL, staticSocketModifiers } from './visuals'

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
 * Strip `type: model` refit modifiers targeting a vanilla model path that was replaced by a
 * `model-swap` on the same hero. Because `model-swap` keeps Valve's vanilla `model_player` path
 * on the target default item, a sibling wearable's stock-model refit (e.g. Slardar's TI10 head
 * refitting `slardar_back.vmdl`) would otherwise hijack the swapped cosmetic.
 */
function stripSwappedModelRefits(node: VdfNode, swappedModels: ReadonlySet<string> | undefined): void {
  if (!swappedModels?.size) return
  const vis = getNode(node, 'visuals')
  if (!vis || vis.opaque) return
  vis.entries = vis.entries.filter((entry) => {
    if (!isNode(entry.value) || getString(entry.value, 'type') !== 'model') return true
    const asset = getString(entry.value, 'asset')?.toLowerCase()
    return !asset || !swappedModels.has(asset)
  })
}

export function applyPlannedItemEdits({
  source,
  schema,
  byTarget,
  anchorModifiers,
  heroModelRemaps,
  overlayHeroes
}: {
  source: string
  schema: SchemaIndex
  byTarget: ReadonlyMap<string, PlannedPatch[]>
  anchorModifiers: ReturnType<typeof resolveModelAnchors>['anchorModifiers']
  heroModelRemaps: ReadonlyMap<string, Map<string, string>>
  overlayHeroes: ReadonlySet<string>
}) {
  const applied: AppliedPatch[] = []
  const splices = []
  const expectedModel = new Map<string, string | null>()
  const modelSwaps: ModelSwap[] = []

  // Pre-collect every vanilla `model_player` path that will be delivered via `model-swap` per hero
  // so sibling wearables' stock-model refits cannot override the swapped cosmetic.
  const swappedModelsByHero = new Map<string, Set<string>>()
  for (const [, patches] of byTarget) {
    const targetNode = patches[0]?.defaultItem.entry.value
    if (!targetNode || typeof targetNode === 'string') continue
    const vanillaModel = getString(targetNode, 'model_player')
    if (!vanillaModel) continue
    for (const patch of patches) {
      if (!patch.cosmetic || patch.defaultItem.id === patch.cosmetic.id || patch.reason !== 'requested') continue
      const cosmeticNode = patch.cosmetic.entry.value
      if (typeof cosmeticNode === 'string') continue
      materializeDeep(source, cosmeticNode)
      let cosmeticModel = modelForStyle(cosmeticNode, patch.style)
      const remapped = cosmeticModel && heroModelRemaps.get(patch.hero)?.get(cosmeticModel.toLowerCase())
      if (remapped) cosmeticModel = remapped
      if (!cosmeticModel || vanillaModel.toLowerCase() === cosmeticModel.toLowerCase()) continue
      let heroSwaps = swappedModelsByHero.get(patch.hero)
      if (!heroSwaps) {
        heroSwaps = new Set<string>()
        swappedModelsByHero.set(patch.hero, heroSwaps)
      }
      heroSwaps.add(vanillaModel.toLowerCase())
    }
  }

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
          stripSwappedModelRefits(clone, swappedModelsByHero.get(patch.hero))
          expectedModel.set(targetId, vanillaModel)
        } else {
          applyVisuals(schema, clone, cosmeticNode, patch.style)
          stripSwappedModelRefits(clone, swappedModelsByHero.get(patch.hero))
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

  return { applied, splices, expectedModel, modelSwaps }
}
