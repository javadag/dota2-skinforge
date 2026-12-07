import fs from 'fs'
import { LOADOUT_PORTRAITS_PATH } from './loadoutPortraits'
import { entryFor, loadManifest, resolveFile } from './overlayManifest'
import { createOverlayAssetWriter } from './overlayAssetWriter'
import type { ApplyOverlayOptions, OverlayResult } from './overlay.types'

export { entryFor, loadManifest, loadManifestFresh, resolveFile, sourceRoots } from './overlayManifest'
export type {
  ApplyOverlayOptions,
  CompanionRefit,
  CosmeticAssetEntry,
  CosmeticAssetsManifest,
  DirAlias,
  EmptySlotRoute,
  OverlayPatch,
  OverlayResult,
  PathMapping
} from './overlay.types'

/** Collect every overlay asset (plus matched companion refits and global guards) for the selected item ids into virtual VPK entries. */
export function applyOverlay(itemIds: Iterable<number>, options: ApplyOverlayOptions = {}): OverlayResult {
  const manifest = options.manifest ?? loadManifest()
  const result: OverlayResult = {
    items: [],
    copied: 0,
    bytes: 0,
    missing: [],
    entries: [],
    patches: [],
    refitSlots: new Set<string>(),
    refitPatchIds: new Set<string>()
  }

  const allPickedIds = new Set<string>([...itemIds].map(String))
  const seen = new Set<string>()
  const { copyGroupFile, copyAlias, copyDirAliases, copyFromValve } = createOverlayAssetWriter(options, result)

  let globalStaged = false

  for (const id of itemIds) {
    const entry = entryFor(id, manifest)
    if (!entry || seen.has(String(id))) continue
    seen.add(String(id))

    if (!globalStaged) {
      globalStaged = true
      for (const gRel of manifest.globalFiles ?? []) {
        // Merged selectively against Valve's stock file by `stageOverlayPortraits.ts`.
        if (gRel.replace(/\\/g, '/').toLowerCase() === LOADOUT_PORTRAITS_PATH) continue
        copyGroupFile('_global', gRel)
      }
      for (const mapping of manifest.globalValveCopies ?? []) copyFromValve(mapping)
    }

    result.items.push({ id: String(id), name: entry.name, hero: entry.hero })

    for (const rel of entry.files) copyGroupFile(entry.group, rel)
    for (const alias of entry.aliases ?? []) copyAlias(entry.group, alias)
    copyDirAliases(entry.group, entry.dirAliases)
    for (const vc of entry.valveCopies ?? []) copyFromValve(vc)

    const pickedStyle =
      options.styles instanceof Map ? options.styles.get(Number(id)) : (options.styles as Record<string, number> | undefined)?.[id]
    const styleKey = pickedStyle !== undefined ? String(pickedStyle) : '0'
    const styleOverride = entry.styles?.[styleKey]
    if (styleOverride) {
      for (const rel of styleOverride.files ?? []) copyGroupFile(entry.group, rel)
      for (const alias of styleOverride.aliases ?? []) copyAlias(entry.group, alias)
      copyDirAliases(entry.group, styleOverride.dirAliases)
      for (const vc of styleOverride.valveCopies ?? []) copyFromValve(vc)
    }

    const activePatchIds = entry.basePatchIds ? new Set<string>(entry.basePatchIds.map(String)) : undefined

    if (entry.refits) {
      for (const [companionId, refit] of Object.entries(entry.refits)) {
        if (!allPickedIds.has(String(companionId))) continue
        for (const rel of refit.files) copyGroupFile(entry.group, rel)
        for (const alias of refit.aliases ?? []) copyAlias(entry.group, alias)
        copyDirAliases(entry.group, refit.dirAliases)
        for (const vc of refit.valveCopies ?? []) copyFromValve(vc)

        const refitPickedStyle =
          options.styles instanceof Map
            ? options.styles.get(Number(companionId))
            : (options.styles as Record<string, number> | undefined)?.[companionId]
        const refitStyleKey = refitPickedStyle !== undefined ? String(refitPickedStyle) : styleKey
        const refitStyleOverride = refit.styles?.[refitStyleKey]
        if (refitStyleOverride) {
          for (const rel of refitStyleOverride.files ?? []) copyGroupFile(entry.group, rel)
          for (const alias of refitStyleOverride.aliases ?? []) copyAlias(entry.group, alias)
          copyDirAliases(entry.group, refitStyleOverride.dirAliases)
          for (const vc of refitStyleOverride.valveCopies ?? []) copyFromValve(vc)
          if (refitStyleOverride.patch) {
            const refitPatchPath = resolveFile(entry.group, refitStyleOverride.patch)
            if (refitPatchPath) {
              result.patches.push({
                text: fs.readFileSync(refitPatchPath, 'utf-8'),
                onlyIds: refit.patchIds ? new Set<string>(refit.patchIds.map(String)) : activePatchIds,
                itemId: String(companionId)
              })
            } else {
              result.missing.push(refitStyleOverride.patch)
            }
          }
        }

        if (refit.slot) result.refitSlots.add(`${entry.hero}/${refit.slot}`)
        if (refit.patchIds) {
          for (const pid of refit.patchIds) {
            result.refitPatchIds.add(String(pid))
            activePatchIds?.add(String(pid))
          }
        }
      }
    }

    const activePatch = styleOverride?.patch ?? entry.patch
    if (activePatch) {
      const patchPath = resolveFile(entry.group, activePatch)
      if (patchPath) {
        result.patches.push({
          text: fs.readFileSync(patchPath, 'utf-8'),
          onlyIds: activePatchIds,
          itemId: String(id)
        })
      } else {
        result.missing.push(activePatch)
      }
    }
  }

  return result
}
