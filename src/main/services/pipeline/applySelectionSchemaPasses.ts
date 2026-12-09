import type { HeroAbilityIconOverrides } from '../../../shared/armory/abilityIcons'
import type { CosmeticAssetsManifest } from '../assets/cosmeticAssets'
import { stageHeroSelectionCards } from '../assets/heroSelectionCards'
import { readEntry, type VpkIndex } from '../dota/vpkService'
import { isPersonaSlot, type CompileResult, type SchemaIndex } from '../modifier'
import { applyOverlaySchemaPatches } from './applyOverlaySchemaPatches'
import { applyAbilityIconOverrides } from './passes/applyUserAbilityIcons'
import { routeWearableModelMerges } from './passes/mergeReconnectWearables'
import { mirrorEventAbilityIcons } from './passes/mirrorEventAbilityIcons'
import { neutralizePersonaAdultWearables } from './passes/neutralizePersonaAdultWearables'
import { stripReplacedBodyWearableModel } from './passes/overlayCleanup'
import { isBaseHeroOverlay, resolveOverlayAbilityIcons } from './passes/resolveOverlayAbilityIcons'
import { resolveOverlayParticleConflicts } from './passes/resolveOverlayParticles'
import { routeEmptySlotWearables } from './passes/routeEmptySlotAttachments'
import type { ResolvedPick } from './resolveSelectionPicks'
import type { stageSelectionAssets } from './stageSelectionAssets'

export async function applySelectionSchemaPasses({
  compiled,
  overlayPicks,
  assets,
  baseText,
  schema,
  manifest,
  dotaVpkIndex,
  abilityIcons,
  warnings
}: {
  compiled: CompileResult
  overlayPicks: ResolvedPick[]
  assets: Awaited<ReturnType<typeof stageSelectionAssets>>
  baseText: string
  schema: SchemaIndex
  manifest: CosmeticAssetsManifest
  dotaVpkIndex: VpkIndex
  abilityIcons: HeroAbilityIconOverrides
  warnings: string[]
}) {
  const { overlay, stagedEntries, stageEntry } = assets
  // Post-compile passes run in a strict order:
  // 1. Overlay schema patches (skipping slots where the user picked a non-overlay wearable)
  // 2. Strip `model_player` when an overlay replaces a hero body without a patch
  // 3. Reconnect wearable model merges (must run before empty-slot attachment routing)
  // 4. Empty-slot `additional_wearable` routing
  // 5. Overlay particle conflict resolution
  // 6. Overlay ability-icon conflict resolution
  // 7. Neutralize non-persona adult wearables for heroes with an active Persona
  // 8. User custom ability-icon overrides (always last so manual choices win)
  const overlayEdits = applyOverlaySchemaPatches(compiled, overlayPicks, assets)
  let { schemaContent } = overlayEdits
  const { overlayTargetIds, patchedTargetIds } = overlayEdits
  const strippedWearables = stripReplacedBodyWearableModel(schemaContent, compiled.report.applied, overlayPicks, manifest, stagedEntries)
  schemaContent = strippedWearables.content
  for (const id of strippedWearables.targets) patchedTargetIds.add(id)

  const personaOverlayHeroes = new Set(
    overlayPicks.filter((pick) => schema.items.get(String(pick.id))?.resolvedSlot === 'persona_selector').map((pick) => pick.hero)
  )
  const mergedWearables = await routeWearableModelMerges({
    content: schemaContent,
    baseText,
    rules: manifest.reconnectRules ?? [],
    manifest,
    schema,
    applied: compiled.report.applied,
    personaHeroes: personaOverlayHeroes,
    entries: stagedEntries,
    stock: dotaVpkIndex,
    warnings
  })
  const routed = routeEmptySlotWearables(
    mergedWearables.content,
    baseText,
    schema,
    compiled.report.applied,
    personaOverlayHeroes,
    stagedEntries,
    dotaVpkIndex,
    manifest
  )
  schemaContent = resolveOverlayParticleConflicts(
    routed.content,
    schema,
    compiled.report.applied,
    overlayTargetIds,
    stagedEntries,
    dotaVpkIndex,
    warnings
  )

  const nonBaseOverlayTargets = new Set(
    overlayPicks
      .filter((pick) => !isBaseHeroOverlay(schema.items.get(String(pick.id))))
      .flatMap((pick) => compiled.report.applied.filter((a) => a.hero === pick.hero && a.slot === pick.slot).map((a) => a.targetId))
  )
  const yieldingOverlayTargets = new Set<string>()
  for (const { id } of overlay.items) {
    const entry = manifest.items[id]
    if (!entry || !isBaseHeroOverlay(schema.items.get(id))) continue
    const targetIds = entry.basePatchIds?.length
      ? entry.basePatchIds.filter((targetId) => overlayTargetIds.has(targetId) && !nonBaseOverlayTargets.has(targetId))
      : [...overlayTargetIds].filter(
          (targetId) => !nonBaseOverlayTargets.has(targetId) && schema.items.get(targetId)?.heroes.includes(entry.hero)
        )
    for (const targetId of targetIds) yieldingOverlayTargets.add(targetId)
  }
  schemaContent = resolveOverlayAbilityIcons(schemaContent, schema, compiled.report.applied, yieldingOverlayTargets)

  const activePersonaHeroes = new Set<string>(personaOverlayHeroes)
  for (const patch of compiled.report.applied) {
    if (isPersonaSlot(patch.slot)) activePersonaHeroes.add(patch.hero)
  }
  const neutralized = neutralizePersonaAdultWearables(schemaContent, schema, activePersonaHeroes)
  schemaContent = neutralized.content
  for (const id of neutralized.targets) patchedTargetIds.add(id)
  for (const override of neutralized.modelOverrides) {
    const destKey = override.destPath.toLowerCase()
    if (stagedEntries.has(destKey)) continue
    const stagedSource = stagedEntries.get(override.sourcePath.toLowerCase())
    if (stagedSource) {
      stageEntry(override.destPath, stagedSource.source, false)
    } else {
      const stockBytes = readEntry(dotaVpkIndex, override.sourcePath)
      if (stockBytes) stageEntry(override.destPath, stockBytes, false)
    }
  }

  const iconEdits = applyAbilityIconOverrides(schemaContent, schema, dotaVpkIndex, abilityIcons, warnings)
  schemaContent = iconEdits.content
  for (const id of iconEdits.targets) patchedTargetIds.add(id)

  for (const id of [...routed.targets, ...mergedWearables.targets]) patchedTargetIds.add(id)
  const eventIconEdits = mirrorEventAbilityIcons(schemaContent, dotaVpkIndex, patchedTargetIds)
  schemaContent = eventIconEdits.content
  for (const id of eventIconEdits.targets) patchedTargetIds.add(id)

  stageHeroSelectionCards(schemaContent, patchedTargetIds, dotaVpkIndex, stageEntry)
  return {
    schemaContent,
    iconTargetCount: iconEdits.targets.length,
    modelSwaps: routed.models + mergedWearables.models,
    totalPatchedCount: Math.max(compiled.report.patchedCount, patchedTargetIds.size)
  }
}
