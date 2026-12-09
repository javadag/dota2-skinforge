import type { ModelSwap } from './compile.types'
import type { PlannedPatch } from './plan'
import { getNode, getString, isNode, materializeDeep, type VdfNode } from './vdf'
import { extraModelPlayers, modelForStyle } from './visuals'

export interface ModelSwapPair {
  destModel: string
  sourceModel: string
}

function applyRemap(model: string | undefined, remaps: ReadonlyMap<string, string> | undefined): string | undefined {
  if (!model) return undefined
  return remaps?.get(model.toLowerCase()) ?? model
}

/**
 * Resolve every `(vanilla, cosmetic)` model pair for a `model-swap` patch:
 * primary `model_player` plus any numbered alternate-form keys (`model_player1`, ...).
 */
export function resolveModelSwapPairs(
  targetNode: VdfNode,
  cosmeticNode: VdfNode,
  style: number,
  remaps: ReadonlyMap<string, string> | undefined
): ModelSwapPair[] {
  const pairs: ModelSwapPair[] = []
  const vanillaModel = getString(targetNode, 'model_player')
  const cosmeticModel = applyRemap(modelForStyle(cosmeticNode, style), remaps)
  if (vanillaModel && cosmeticModel && vanillaModel.toLowerCase() !== cosmeticModel.toLowerCase()) {
    pairs.push({ destModel: vanillaModel, sourceModel: cosmeticModel })
  }
  for (const { key, model: vanillaExtra } of extraModelPlayers(targetNode)) {
    const cosmeticExtra = applyRemap(getString(cosmeticNode, key), remaps)
    if (cosmeticExtra && vanillaExtra.toLowerCase() !== cosmeticExtra.toLowerCase()) {
      pairs.push({ destModel: vanillaExtra, sourceModel: cosmeticExtra })
    }
  }
  return pairs
}

export function buildModelSwaps(
  patch: PlannedPatch,
  targetNode: VdfNode,
  cosmeticNode: VdfNode,
  remaps: ReadonlyMap<string, string> | undefined
): ModelSwap[] {
  if (!patch.cosmetic || patch.reason !== 'requested') return []
  return resolveModelSwapPairs(targetNode, cosmeticNode, patch.style, remaps).map(({ destModel, sourceModel }) => ({
    hero: patch.hero,
    slot: patch.slot,
    itemName: patch.cosmetic!.name,
    destModel,
    sourceModel
  }))
}

/**
 * Pre-collect every vanilla `model_player` (and `model_playerN`) path delivered via `model-swap`
 * per hero so sibling wearables' stock-model refits cannot override the swapped cosmetic.
 */
export function collectSwappedModelsByHero(
  source: string,
  byTarget: ReadonlyMap<string, PlannedPatch[]>,
  heroModelRemaps: ReadonlyMap<string, Map<string, string>>
): Map<string, Set<string>> {
  const swappedModelsByHero = new Map<string, Set<string>>()
  for (const [, patches] of byTarget) {
    const targetNode = patches[0]?.defaultItem.entry.value
    if (!targetNode || typeof targetNode === 'string') continue
    if (!getString(targetNode, 'model_player')) continue
    for (const patch of patches) {
      if (!patch.cosmetic || patch.defaultItem.id === patch.cosmetic.id || patch.reason !== 'requested') continue
      const cosmeticNode = patch.cosmetic.entry.value
      if (typeof cosmeticNode === 'string') continue
      materializeDeep(source, cosmeticNode)
      const pairs = resolveModelSwapPairs(targetNode, cosmeticNode, patch.style, heroModelRemaps.get(patch.hero))
      if (pairs.length === 0) continue
      let heroSwaps = swappedModelsByHero.get(patch.hero)
      if (!heroSwaps) {
        heroSwaps = new Set<string>()
        swappedModelsByHero.set(patch.hero, heroSwaps)
      }
      for (const { destModel } of pairs) heroSwaps.add(destModel.toLowerCase())
    }
  }
  return swappedModelsByHero
}

/**
 * Strip `type: model` refit modifiers targeting a vanilla model path that was replaced by a
 * `model-swap` on the same hero. Because `model-swap` keeps Valve's vanilla `model_player` path
 * on the target default item, a sibling wearable's stock-model refit (e.g. Slardar's TI10 head
 * refitting `slardar_back.vmdl`) would otherwise hijack the swapped cosmetic.
 */
export function stripSwappedModelRefits(node: VdfNode, swappedModels: ReadonlySet<string> | undefined): void {
  if (!swappedModels?.size) return
  const vis = getNode(node, 'visuals')
  if (!vis || vis.opaque) return
  vis.entries = vis.entries.filter((entry) => {
    if (!isNode(entry.value) || getString(entry.value, 'type') !== 'model') return true
    const asset = getString(entry.value, 'asset')?.toLowerCase()
    return !asset || !swappedModels.has(asset)
  })
}
