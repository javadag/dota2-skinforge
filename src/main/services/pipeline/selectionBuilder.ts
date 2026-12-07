/**
 * Compiles a loadout into `items_game.txt` and packages models, overlays,
 * reconnect merges, and ability-icon overrides into a multi-chunk Source 2 VPK.
 */

import { ITEMS_GAME_VPK_PATH } from '../dota/vpkFormat'
import fs from 'fs'
import path from 'path'
import { countAbilityIconOverrides } from '../../../shared/armory/abilityIcons'
import { getStagingPackPath } from '../app/appPaths'
import { ensurePackagesForGroups } from '../assets/assetDeliveryService'
import * as cosmeticAssets from '../assets/cosmeticAssets'
import { checkDrift, writeBaseline } from '../dota/itemsGameBaseline'
import * as vpk from '../dota/vpkService'
import { readEntry } from '../dota/vpkService'
import * as modifier from '../modifier'
import { readItemsSection } from '../modifier/itemBlocks'
import { applySelectionSchemaPasses } from './applySelectionSchemaPasses'
import { resolveSelectionPicks } from './resolveSelectionPicks'
import { stageSelectionAssets } from './stageSelectionAssets'
import { assertDirVpk, type ProgressCallback } from './pipelineStatus'
import { throwIfAborted } from './cancelError'

import type { BuildSelectionOptions, BuildSelectionResult } from './selectionPack.types'
export type { BuildSelectionOptions, BuildSelectionResult, PackedVpkResult, SelectionPick, SelectionReport } from './selectionPack.types'

/**
 * Compile the user's slot selections and required resources into a Source 2 VPK.
 *
 * Armory IDs are converted to schema names and handed to the planner, which handles
 * explicit slot selections, persona pieces, and `force_default_item_into_slot_index_when_equipped`.
 */
export async function buildSelectionPack(
  options: BuildSelectionOptions,
  onProgress: ProgressCallback = () => {}
): Promise<BuildSelectionResult> {
  const { dotaGameDir, picks, abilityIcons = {}, signal, ensurePackages } = options
  throwIfAborted(signal)
  const hasAbilityIcons = countAbilityIconOverrides(abilityIcons) > 0
  if (!picks.length && !hasAbilityIcons) throw new Error('No cosmetics or ability icons selected.')

  const dotaVpk = path.join(dotaGameDir, 'dota', 'pak01_dir.vpk')
  if (!fs.existsSync(dotaVpk)) throw new Error(`Valve schema not found at ${dotaVpk}`)

  onProgress({ step: 1, total: 5, message: 'Extracting fresh items schema from Dota 2...' })
  const dotaVpkIndex = vpk.getOrLoadVpkIndex(dotaVpk)
  const schemaBytes = readEntry(dotaVpkIndex, ITEMS_GAME_VPK_PATH)
  if (!schemaBytes) throw new Error(`Failed to extract items_game.txt from ${dotaVpk}`)

  onProgress({ step: 2, total: 5, message: 'Resolving selections against the schema...' })
  const baseText = schemaBytes.toString('utf-8')
  const parsedDoc = modifier.parseVdf(baseText, { opaque: modifier.isOpaqueBlock })
  const schema = modifier.buildSchema(baseText, { document: parsedDoc })
  const manifest = cosmeticAssets.loadManifestFresh()
  const personaSlotsOnlyIds = new Set(manifest.personaSlotsOnlyIds ?? [])
  const drift = checkDrift(baseText)

  const selection = resolveSelectionPicks(picks, schema, manifest, personaSlotsOnlyIds)
  const { equipped, customizations, unresolved, resolvedIds, overlayPicks } = selection

  if (!Object.keys(equipped).length && !hasAbilityIcons) {
    throw new Error(
      'None of the selections could be resolved:\n' + unresolved.map((s) => `  - ${s.hero}/${s.slot}: ${s.reason}`).join('\n')
    )
  }

  onProgress({ step: 3, total: 5, message: 'Compiling selections into the schema...' })
  const compiled = modifier.compileItemsGame(baseText, equipped, customizations, {
    document: parsedDoc,
    schema,
    overlayIds: overlayPicks.map((pick) => pick.id),
    personaSlotsOnlyIds
  })
  if (!compiled.report.validation.ok) {
    throw new Error(`Generated items_game.txt failed validation:\n${compiled.report.validation.errors.join('\n')}`)
  }
  const warnings = [...compiled.report.warnings]
  if (drift.note) warnings.unshift(drift.note)

  onProgress({ step: 4, total: 5, message: 'Packaging arcana/persona assets...' })

  const groups = new Set(
    [...resolvedIds].flatMap((id) => {
      const group = cosmeticAssets.entryFor(id, manifest)?.group
      return group ? [group] : []
    })
  )
  if (overlayPicks.length || groups.size) {
    const fetchGroups = ensurePackages ?? ((g, cb) => ensurePackagesForGroups(g, cb, undefined, signal))
    await fetchGroups([...groups], (msg) => onProgress({ step: 4, total: 5, message: msg }))
  }
  throwIfAborted(signal)

  const assets = await stageSelectionAssets({
    dotaGameDir,
    dotaVpk,
    dotaVpkIndex,
    baseText,
    schema,
    manifest,
    compiled,
    selection,
    personaSlotsOnlyIds,
    warnings
  })
  const { stagedEntries, stageEntry, modelOverrides, overlay } = assets
  const passes = await applySelectionSchemaPasses({
    compiled,
    overlayPicks,
    assets,
    baseText,
    schema,
    manifest,
    dotaVpkIndex,
    abilityIcons,
    warnings
  })
  const { schemaContent, totalPatchedCount } = passes
  const modelSwaps = assets.modelSwaps + passes.modelSwaps

  if (!Object.keys(equipped).length && !passes.iconTargetCount) {
    throw new Error(warnings.join('\n') || 'No ability icon overrides could be applied.')
  }

  // Final structural guard: verify post-compile passes kept `items_game.txt` valid VDF.
  readItemsSection(schemaContent)

  stageEntry(ITEMS_GAME_VPK_PATH, Buffer.from(schemaContent, 'utf-8'), true)

  const createdTemporaryOutputDirectory = !options.outDir
  let outDir: string
  if (options.outDir) {
    outDir = options.outDir
    fs.mkdirSync(outDir, { recursive: true })
    for (const name of fs.readdirSync(outDir)) {
      if (/^pak01_.*\.vpk$/i.test(name)) fs.rmSync(path.join(outDir, name), { force: true })
    }
  } else {
    const stagingParent = path.dirname(getStagingPackPath())
    fs.mkdirSync(stagingParent, { recursive: true })
    outDir = fs.mkdtempSync(path.join(stagingParent, '.staging_pack_out-'))
  }

  try {
    onProgress({ step: 5, total: 5, message: 'Packing assets into multi-chunk VPK...' })
    const dirVpk = path.join(outDir, 'pak01_dir.vpk')
    const packed = vpk.packVpk(Array.from(stagedEntries.values()), dirVpk)
    if (!packed.ok) throw new Error(`VPK packing failed: ${JSON.stringify(packed)}`)

    writeBaseline(drift.current)

    const chunkVpk = path.join(outDir, 'pak01_000.vpk')
    assertDirVpk(dirVpk)
    const packBytes = (fs.existsSync(dirVpk) ? fs.statSync(dirVpk).size : 0) + (fs.existsSync(chunkVpk) ? fs.statSync(chunkVpk).size : 0)

    return {
      outDir,
      dirVpk,
      chunkVpk,
      files: modelOverrides + modelSwaps + overlay.copied,
      bytes: overlay.bytes,
      patchBlocks: totalPatchedCount,
      itemsGameBytes: schemaContent.length,
      packBytes,
      report: {
        patchedCount: totalPatchedCount,
        itemsTouched: totalPatchedCount,
        applied: compiled.report.applied.map((a) => ({
          hero: a.hero,
          slot: a.slot,
          itemName: a.itemName,
          targetId: a.targetId,
          reason: a.reason
        })),
        skipped: [...unresolved, ...compiled.report.skipped],
        warnings,
        modelOverrides,
        modelSwaps,
        overlays: overlay.items,
        overlayFiles: overlay.copied,
        overlayBytes: overlay.bytes,
        overlayMissing: overlay.missing,
        validation: {
          ok: compiled.report.validation.ok,
          errors: compiled.report.validation.errors
        }
      }
    }
  } catch (err) {
    if (createdTemporaryOutputDirectory) {
      try {
        fs.rmSync(outDir, { recursive: true, force: true })
      } catch {}
    }
    throw err
  }
}
