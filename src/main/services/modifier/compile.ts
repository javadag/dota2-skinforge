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

import { applyPlannedItemEdits } from './applyPlannedItemEdits'
import type { CompileOptions, CompileResult } from './compile.types'
import { buildPlan, type CustomizationsMap } from './plan'
import { resolveModelAnchors } from './resolveModelAnchors'
import { buildSchema, isOpaqueBlock } from './schema'
import { validateCompiledItems } from './validateCompiledItems'
import { applySplices, getNode, getString, isNode, materializeDeep, parseVdf } from './vdf'
import { assetModifiers, flattenVisuals } from './visuals'

export type {
  AppliedPatch,
  CompileOptions,
  CompileReport,
  CompileResult,
  EntityModelOverride,
  ModelSwap,
  PatchReason,
  ValidationResult
} from './compile.types'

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
  const overlayIds = new Set([...(options.overlayIds ?? [])].map(String))
  const { anchorModifiers, entityModelOverrides } = resolveModelAnchors(source, schema, plan.patches, overlayIds, warnings)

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

  const { applied, splices, expectedModel, modelSwaps } = applyPlannedItemEdits({
    source,
    schema,
    byTarget,
    anchorModifiers,
    heroModelRemaps,
    overlayHeroes
  })
  const content = applySplices(source, splices)
  const validation = validateCompiledItems(content, doc, expectedModel, warnings)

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
