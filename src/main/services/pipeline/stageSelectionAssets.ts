import fs from 'fs'
import path from 'path'
import { receiptFor } from '../assets/assetReceipt'
import * as cosmeticAssets from '../assets/cosmeticAssets'
import * as vpk from '../dota/vpkService'
import { readVpkEntry, type VpkIndex, type VpkPackEntry } from '../dota/vpkService'
import * as modifier from '../modifier'
import { getNode, getString, isNode, materializeDeep } from '../modifier/vdf'
import { assetModifiers, flattenVisuals } from '../modifier/visuals'
import { sameSetOverlaySlots } from './passes/overlayCleanup'
import { recolorPrismaticAssets } from './passes/recolorPrismaticAssets'
import type { resolveSelectionPicks } from './resolveSelectionPicks'
import { stageOverlayPortraits } from './stageOverlayPortraits'

function warnMissingAssetReceipts(
  dotaGameDir: string,
  dotaVpkIndex: VpkIndex,
  baseText: string,
  schema: modifier.SchemaIndex,
  resolvedIds: Set<number>,
  stagedEntries: ReadonlyMap<string, VpkPackEntry>,
  warnings: string[]
): void {
  try {
    const coreVpk = path.join(dotaGameDir, 'core', 'pak01_dir.vpk')
    const coreIndex = fs.existsSync(coreVpk) ? vpk.getOrLoadVpkIndex(coreVpk) : undefined
    const indexes = coreIndex ? [dotaVpkIndex, coreIndex] : [dotaVpkIndex]
    const cache = new Map<string, Buffer | null>()

    for (const id of resolvedIds) {
      const receipt = receiptFor(baseText, String(id), { indexes, cache }, schema)
      if (!receipt) continue
      const absent = receipt.missing.filter((rel) => !stagedEntries.has(rel.replace(/\\/g, '/').toLowerCase()))
      if (absent.length) {
        warnings.push(
          `${receipt.item.name}: ${absent.length} file(s) it needs are in neither the game nor this pack (` +
            absent.slice(0, 3).join(', ') +
            (absent.length > 3 ? '...' : '') +
            ')'
        )
      }
    }
  } catch {
    // Best-effort diagnostic guard rail.
  }
}

export async function stageSelectionAssets({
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
}: {
  dotaGameDir: string
  dotaVpk: string
  dotaVpkIndex: VpkIndex
  baseText: string
  schema: modifier.SchemaIndex
  manifest: cosmeticAssets.CosmeticAssetsManifest
  compiled: modifier.CompileResult
  selection: ReturnType<typeof resolveSelectionPicks>
  personaSlotsOnlyIds: Set<number>
  warnings: string[]
}) {
  const { resolvedIds, itemStylesMap, prismaticColorsMap, overlayPicks, resolvedPickEntries } = selection
  const replacementPersonas = overlayPicks.filter((pick) => personaSlotsOnlyIds.has(pick.id))
  const stagedEntries = new Map<string, VpkPackEntry>()
  const stageEntry = (rel: string, source: string | Buffer, force = false): boolean => {
    const key = rel.replace(/\\/g, '/').toLowerCase()
    if (!force && stagedEntries.has(key)) return false
    stagedEntries.set(key, { vpkPath: rel.replace(/\\/g, '/'), source })
    return true
  }

  let modelOverrides = 0
  for (const override of compiled.report.entityModelOverrides) {
    const src = override.overrideModel.replace(/\.vmdl$/i, '') + '.vmdl_c'
    const rel = override.baseModel.replace(/\.vmdl$/i, '') + '.vmdl_c'
    const bytes = readVpkEntry(dotaVpkIndex, src, { fallbackCompiled: true })
    // Skip overwriting a base `.vmdl_c` when the override references it for animations (e.g. Tiny sets);
    // overwriting creates a self-reference loop (static T-pose), while the anchored `entity_model` still works.
    if (bytes && !bytes.toString('latin1').toLowerCase().includes(override.baseModel.toLowerCase())) {
      stageEntry(rel, bytes, true)
      modelOverrides++
    }
  }

  const copyModelSwap = (swap: (typeof compiled.report.modelSwaps)[number], force = false): boolean => {
    const src = swap.sourceModel.replace(/\.vmdl$/i, '') + '.vmdl_c'
    const rel = swap.destModel.replace(/\.vmdl$/i, '') + '.vmdl_c'
    const key = rel.replace(/\\/g, '/').toLowerCase()
    if (!force && stagedEntries.has(key)) return true
    const bytes = readVpkEntry(dotaVpkIndex, src, { fallbackCompiled: true })
    if (bytes) {
      stageEntry(rel, bytes, force)
      return true
    }
    return false
  }

  let modelSwaps = 0
  for (const swap of compiled.report.modelSwaps) {
    if (copyModelSwap(swap)) modelSwaps++
    else warnings.push(`${swap.hero}/${swap.slot}: "${swap.itemName}" model is not in Valve's VPK (${swap.sourceModel})`)
  }

  const overlay = cosmeticAssets.applyOverlay(resolvedIds, {
    dotaVpk,
    vpkIndex: dotaVpkIndex,
    styles: itemStylesMap,
    manifest
  })
  for (const { hero, id } of replacementPersonas) {
    const entry = manifest.items[id]
    if (!entry) throw new Error(`Missing model replacement configuration for Persona ${id}`)
    const model = `${modifier.baseModelForHero(hero)}_c`
    const required = new Set([...entry.files, ...(entry.valveCopies ?? []).map((copy) => copy.dst), entry.patch])
    const missing = overlay.missing.filter((asset) => required.has(asset))
    if (!overlay.entries.some((asset) => asset.vpkPath === model) && !missing.includes(model)) missing.unshift(model)
    if (missing.length) throw new Error(`Missing model replacement assets for ${entry.name}: ${missing.join(', ')}`)
  }
  for (const entry of overlay.entries) stageEntry(entry.vpkPath, entry.source, true)

  const portraits = stageOverlayPortraits({
    baseText,
    schema,
    overlayPicks,
    itemStylesMap,
    manifest,
    stagedEntries,
    stageEntry,
    overlay,
    compiled,
    dotaVpkIndex
  })
  if (overlay.missing.length) {
    warnings.push(
      `Missing arcana/persona files for ${overlay.items.map((i) => i.name).join(', ')}: ` +
        overlay.missing.slice(0, 3).join(', ') +
        (overlay.missing.length > 3 ? '...' : '')
    )
  }

  // Slots owned by an active overlay (or its same-set companion pieces). Explicit user picks
  // on any *other* slot win over the overlay bundle, so their models are re-copied on top.
  const personaOverlayItemIds = new Set(
    overlayPicks.filter((pick) => schema.items.get(String(pick.id))?.resolvedSlot === 'persona_selector').map((pick) => String(pick.id))
  )
  const overlayOwnedSlots = new Set<string>(sameSetOverlaySlots(overlayPicks, resolvedPickEntries, manifest))
  for (const pick of overlayPicks) {
    overlayOwnedSlots.add(`${pick.hero}/${pick.slot}`)
    const item = schema.items.get(String(pick.id))
    if (item?.resolvedSlot) overlayOwnedSlots.add(`${pick.hero}/${item.resolvedSlot}`)
  }
  for (const swap of compiled.report.modelSwaps) {
    const slotKey = `${swap.hero}/${swap.slot}`
    if (!overlayOwnedSlots.has(slotKey) && !overlay.refitSlots.has(slotKey)) copyModelSwap(swap, true)
  }

  const equippedTerrorbladeParticles = new Set<string>()
  for (const pick of resolvedPickEntries) {
    if (pick.hero !== 'terrorblade') continue
    const item = schema.items.get(String(pick.id))
    const itemNode = item?.entry.value
    if (!itemNode || typeof itemNode === 'string') continue
    materializeDeep(baseText, itemNode)
    const visuals = getNode(itemNode, 'visuals')
    if (!visuals || visuals.opaque) continue
    const flattened = flattenVisuals(schema, visuals, itemStylesMap.get(pick.id) ?? 0)
    for (const mod of assetModifiers(flattened)) {
      if (!isNode(mod.value)) continue
      const modifierPath = getString(mod.value, 'modifier')
      if (modifierPath && modifierPath.toLowerCase().endsWith('.vpcf')) {
        equippedTerrorbladeParticles.add(modifierPath)
      }
    }
  }

  await recolorPrismaticAssets({
    resolvedIds,
    prismaticColors: prismaticColorsMap,
    stagedEntries,
    stock: dotaVpkIndex,
    equippedParticleRoots: equippedTerrorbladeParticles,
    warnings
  })

  warnMissingAssetReceipts(dotaGameDir, dotaVpkIndex, baseText, schema, resolvedIds, stagedEntries, warnings)

  return { stagedEntries, stageEntry, modelOverrides, modelSwaps, overlay, overlayOwnedSlots, personaOverlayItemIds, ...portraits }
}
