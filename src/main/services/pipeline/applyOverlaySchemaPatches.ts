import { normalizePortraitGameModifiers } from '../assets/heroPortraits'
import * as itemBlocks from '../modifier/itemBlocks'
import type { CompileResult } from '../modifier'
import { detectEol, parseVdf, serializeValue } from '../modifier/vdf'
import { mergeAssetModifiers } from '../modifier/visuals'
import type { ResolvedPick } from './resolveSelectionPicks'
import type { stageSelectionAssets } from './stageSelectionAssets'

export function applyOverlaySchemaPatches(
  compiled: CompileResult,
  overlayPicks: ResolvedPick[],
  assets: Awaited<ReturnType<typeof stageSelectionAssets>>
) {
  const {
    overlay,
    overlayOwnedSlots,
    personaOverlayItemIds,
    overlayPortraitOverrides,
    stockPortraitsText,
    stagedBackgrounds,
    officialModelByAsset
  } = assets
  let schemaContent = compiled.content
  const overlayTargetIds = new Set(
    compiled.report.applied.filter(({ hero, slot }) => overlayOwnedSlots.has(`${hero}/${slot}`)).map(({ targetId }) => targetId)
  )
  const patchedTargetIds = new Set<string>(compiled.report.applied.map((a) => a.targetId))

  if (overlay.patches.length) {
    const fallbackOwn = new Set<string>()
    const fallbackOwnByItemId = new Map<string, Set<string>>()
    for (const pick of overlayPicks) {
      const idStr = String(pick.id)
      if (personaOverlayItemIds.has(idStr)) continue
      const itemTargets = fallbackOwnByItemId.get(idStr) ?? new Set<string>()
      for (const entry of compiled.report.applied) {
        if (entry.hero === pick.hero && entry.slot === pick.slot) {
          fallbackOwn.add(entry.targetId)
          itemTargets.add(entry.targetId)
        }
      }
      fallbackOwnByItemId.set(idStr, itemTargets)
    }
    const userPickedTargetIds = new Set<string>(
      compiled.report.applied
        .filter(
          (a) =>
            (a.reason === 'requested' || a.reason === 'model-swap') &&
            !overlayOwnedSlots.has(`${a.hero}/${a.slot}`) &&
            !overlay.refitPatchIds.has(a.targetId) &&
            a.slot !== 'persona_selector'
        )
        .map((a) => a.targetId)
    )
    const patchSpecs = overlay.patches.map((p) => ({
      text: p.text,
      onlyIds:
        p.onlyIds ??
        (p.itemId && personaOverlayItemIds.has(p.itemId)
          ? undefined
          : p.itemId
            ? (fallbackOwnByItemId.get(p.itemId) ?? fallbackOwn)
            : fallbackOwn)
    }))
    const merged = itemBlocks.mergePatchList(schemaContent, patchSpecs, {
      sanitize: true,
      skipIds: userPickedTargetIds
    })
    schemaContent = merged.text
    for (const id of [...merged.stats.applied, ...merged.stats.added]) {
      overlayTargetIds.add(id)
      patchedTargetIds.add(id)
    }

    // Preserve `portrait_game` modifiers from skipped overlay blocks (e.g. PA Persona's
    // `items_patch.txt` item 137 when the user also picks a custom Persona helmet).
    const skippedPortraitChanges = new Map<string, string>()
    const currentBlocks = itemBlocks.readItemsSection(schemaContent).blocks
    const eol = detectEol(schemaContent)
    for (const id of userPickedTargetIds) {
      const mods = overlayPortraitOverrides.byItemId.get(id)
      if (!mods?.length) continue
      const span = currentBlocks.get(id)
      if (!span) continue
      const root = parseVdf(schemaContent.slice(span.start, span.end)).root
      mergeAssetModifiers(root, mods)
      skippedPortraitChanges.set(id, serializeValue(root, 2, eol))
    }
    if (skippedPortraitChanges.size) {
      schemaContent = itemBlocks.applyItemBlocks(schemaContent, skippedPortraitChanges, { sanitize: false }).text
    }
    if (stockPortraitsText && overlayPortraitOverrides.byItemId.size) {
      const portraitPatchIds = new Set([...overlayTargetIds, ...overlayPortraitOverrides.byItemId.keys()])
      schemaContent = normalizePortraitGameModifiers(schemaContent, stockPortraitsText, portraitPatchIds, {
        officialModelByAsset,
        stagedBackgrounds
      })
    }
  }

  return { schemaContent, overlayTargetIds, patchedTargetIds }
}
