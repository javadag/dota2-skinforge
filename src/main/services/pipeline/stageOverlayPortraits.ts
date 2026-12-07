import fs from 'fs'
import * as cosmeticAssets from '../assets/cosmeticAssets'
import {
  HERO_PORTRAITS_CARD_PATH,
  HERO_PORTRAITS_PATH,
  remapHeroPortraitCards,
  remapHeroPortraits,
  type HeroPortraitRemap
} from '../assets/heroPortraits'
import { LOADOUT_PORTRAITS_PATH, mergeLoadoutPortraits } from '../assets/loadoutPortraits'
import { normalizeModelKey } from '../assets/portraitBackground'
import { readEntry, type VpkIndex, type VpkPackEntry } from '../dota/vpkService'
import * as modifier from '../modifier'
import * as itemBlocks from '../modifier/itemBlocks'
import { getNode, getString, isNode, materializeDeep, parseVdf, serializeValue } from '../modifier/vdf'
import { assetModifiers, flattenVisuals } from '../modifier/visuals'
import type { ResolvedPick } from './resolveSelectionPicks'

export interface StageOverlayPortraitsInput {
  baseText: string
  schema: modifier.SchemaIndex
  overlayPicks: ResolvedPick[]
  itemStylesMap: Map<number, number>
  manifest: cosmeticAssets.CosmeticAssetsManifest
  stagedEntries: ReadonlyMap<string, VpkPackEntry>
  stageEntry: (rel: string, source: string | Buffer, force?: boolean) => boolean
  overlay: cosmeticAssets.OverlayResult
  compiled: modifier.CompileResult
  dotaVpkIndex: VpkIndex
}

export function extractOverlayPortraitOverrides(patches: ReadonlyArray<{ text: string; onlyIds?: ReadonlySet<string> }>) {
  const byAsset = new Map<string, string>()
  const byItemId = new Map<string, modifier.VdfNode[]>()

  for (const patch of patches) {
    for (const [id, span] of itemBlocks.readPatchBlocks(patch.text)) {
      if (patch.onlyIds && !patch.onlyIds.has(id)) continue
      const blockText = patch.text.slice(span.start, span.end)
      if (!blockText.includes('portrait_game')) continue

      const visuals = getNode(parseVdf(blockText).root, 'visuals')
      if (!visuals || visuals.opaque) continue

      const mods: modifier.VdfNode[] = []
      for (const entry of assetModifiers(visuals)) {
        if (!isNode(entry.value) || getString(entry.value, 'type') !== 'portrait_game') continue
        mods.push(entry.value)
        const asset = getString(entry.value, 'asset')
        const modNode = getNode(entry.value, 'modifier')
        if (asset && modNode && !modNode.opaque) {
          const key = normalizeModelKey(asset)
          if (!byAsset.has(key)) byAsset.set(key, serializeValue(modNode, 1, '\n'))
        }
      }
      if (mods.length) byItemId.set(id, [...(byItemId.get(id) ?? []), ...mods])
    }
  }

  return { byAsset, byItemId }
}

function findEntityModelOverride(baseText: string, schema: modifier.SchemaIndex, pick: ResolvedPick, style: number): string | undefined {
  const itemNode = schema.items.get(String(pick.id))?.entry.value
  if (!itemNode || typeof itemNode === 'string') return undefined

  materializeDeep(baseText, itemNode)
  const visuals = getNode(itemNode, 'visuals')
  if (!visuals || visuals.opaque) return undefined

  const targetEntity = `npc_dota_hero_${pick.hero}`
  const swap = assetModifiers(flattenVisuals(schema, visuals, style)).find(
    (e) => isNode(e.value) && getString(e.value, 'type') === 'entity_model' && getString(e.value, 'asset') === targetEntity
  )
  return swap && isNode(swap.value) ? getString(swap.value, 'modifier') : undefined
}

function collectOverlayPortraitRemaps(input: StageOverlayPortraitsInput, patchOverrides: ReadonlyMap<string, string>): HeroPortraitRemap[] {
  const { baseText, schema, overlayPicks, itemStylesMap, manifest, stagedEntries } = input
  const remaps: HeroPortraitRemap[] = []

  for (const pick of overlayPicks) {
    const entry = cosmeticAssets.entryFor(pick.id, manifest)
    if (!entry) continue

    const baseModel = modifier.baseModelForHero(pick.hero)
    const compiledBase = normalizeModelKey(`${baseModel.replace(/\.vmdl$/i, '')}.vmdl_c`)
    // Only remap portraits when the overlay actually replaces the hero's root model on disk.
    if (!stagedEntries.has(compiledBase)) continue

    const overrideModel = findEntityModelOverride(baseText, schema, pick, itemStylesMap.get(pick.id) ?? 0) ?? ''
    const baseOverrideBlock = patchOverrides.get(normalizeModelKey(baseModel))
    if (!overrideModel && !baseOverrideBlock) continue

    remaps.push({ hero: pick.hero, baseModel, overrideModel, overrideBlock: baseOverrideBlock })

    // Some persona overlays also overwrite an alternate root model (e.g. PA/CM Arcana) and
    // alias it to the base hero model; remap that key too so cameras match either path.
    for (const alias of entry.aliases ?? []) {
      if (normalizeModelKey(alias.dst) !== compiledBase || !/\.vmdl_c$/i.test(alias.src)) continue
      if (!stagedEntries.has(normalizeModelKey(alias.src))) continue
      const altBaseModel = alias.src.replace(/\\/g, '/').replace(/\.vmdl_c$/i, '.vmdl')
      remaps.push({
        hero: pick.hero,
        baseModel: altBaseModel,
        vanillaModel: baseModel,
        overrideModel,
        overrideBlock: patchOverrides.get(altBaseModel.toLowerCase()) ?? baseOverrideBlock
      })
    }
  }

  return remaps
}

function stageLoadoutPortraits(input: StageOverlayPortraitsInput): void {
  const { manifest, overlay, dotaVpkIndex, stageEntry } = input
  const loadoutRel = (manifest.globalFiles ?? []).find((rel) => normalizeModelKey(rel) === LOADOUT_PORTRAITS_PATH)
  if (!overlay.items.length || !loadoutRel) return

  const bundledPath = cosmeticAssets.resolveFile('_global', loadoutRel)
  if (!bundledPath) return

  try {
    const stockLoadout = readEntry(dotaVpkIndex, LOADOUT_PORTRAITS_PATH)
    if (!stockLoadout) return
    const merged = mergeLoadoutPortraits(
      stockLoadout.toString('utf8'),
      fs.readFileSync(bundledPath, 'utf8'),
      overlay.items.map((item) => item.hero)
    )
    if (merged) stageEntry(LOADOUT_PORTRAITS_PATH, merged, true)
  } catch {
    // Leave Valve's preview configuration mounted if either input cannot be read or parsed.
    overlay.missing.push(LOADOUT_PORTRAITS_PATH)
  }
}

export function stageOverlayPortraits(input: StageOverlayPortraitsInput) {
  const { stagedEntries, stageEntry, overlay, compiled, dotaVpkIndex } = input
  const overlayPortraitOverrides = extractOverlayPortraitOverrides(overlay.patches)
  const portraitRemaps: HeroPortraitRemap[] = [
    ...compiled.report.entityModelOverrides.map((o) => ({
      hero: o.hero,
      baseModel: o.baseModel,
      overrideModel: o.overrideModel,
      overrideBlock: overlayPortraitOverrides.byAsset.get(normalizeModelKey(o.baseModel))
    })),
    ...collectOverlayPortraitRemaps(input, overlayPortraitOverrides.byAsset)
  ]

  const stagedBackgrounds = new Set([...stagedEntries.keys()].filter((key) => key.endsWith('.vmat_c')))
  const officialModelByAsset = new Map<string, string>()
  for (const remap of portraitRemaps) {
    if (!remap.overrideModel) continue
    const key = normalizeModelKey(remap.baseModel)
    if (!officialModelByAsset.has(key)) officialModelByAsset.set(key, remap.overrideModel)
  }

  const stockPortraitsText =
    portraitRemaps.length || overlayPortraitOverrides.byItemId.size
      ? (readEntry(dotaVpkIndex, HERO_PORTRAITS_PATH)?.toString('utf8') ?? '')
      : ''

  if (portraitRemaps.length) {
    if (stockPortraitsText) {
      const remapped = remapHeroPortraits(stockPortraitsText, portraitRemaps, { stagedBackgrounds })
      if (remapped) stageEntry(HERO_PORTRAITS_PATH, remapped, true)
    }
    const stockCards = readEntry(dotaVpkIndex, HERO_PORTRAITS_CARD_PATH)
    if (stockCards) {
      const remapped = remapHeroPortraitCards(stockCards.toString('utf8'), stockPortraitsText, portraitRemaps, { stagedBackgrounds })
      if (remapped) stageEntry(HERO_PORTRAITS_CARD_PATH, remapped, true)
    }
  }

  stageLoadoutPortraits(input)
  return { overlayPortraitOverrides, stockPortraitsText, stagedBackgrounds, officialModelByAsset }
}
