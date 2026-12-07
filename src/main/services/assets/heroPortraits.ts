import { parseVdf, type Splice, detectEol, isNode, serializeValue, cloneNode, applySplices, getNode, getString } from '../modifier/vdf'
import { assetModifiers } from '../modifier/visuals'
import { readItemsSection } from '../modifier/itemBlocks'
import { resolvePortraitBackground, normalizeModelKey, type HeroPortraitRemap } from './portraitBackground'
export { resolvePortraitBackground, type HeroPortraitRemap, type PortraitBackgroundOptions } from './portraitBackground'
export { remapHeroPortraitCards } from './heroPortraitCards'

export const HERO_PORTRAITS_PATH = 'scripts/npc/portraits.txt'

export const HERO_PORTRAITS_CARD_PATH = 'scripts/npc/portraits_card.txt'

export interface RemapHeroPortraitsOptions {
  /** Lowercased VPK paths of staged `.vmat_c` files (e.g. Windrunner Arcana `valveCopies`). */
  stagedBackgrounds?: ReadonlySet<string>
}

export interface NormalizePortraitGameOptions extends RemapHeroPortraitsOptions {
  /** Map from lowercased vanilla model path to the official cosmetic model path in stock `portraits.txt`. */
  officialModelByAsset?: ReadonlyMap<string, string>
}

/**
 * Remap in-game HUD portrait entries in Valve's `scripts/npc/portraits.txt` for heroes
 * whose root `.vmdl_c` is replaced on disk (e.g. Axe Unleashed, Arcanas, Personas).
 *
 * Because SkinForge replaces the vanilla root model file on disk for reconnect safety
 * rather than relying on `entity_model` at runtime, Dota 2 looks up the hero's vanilla
 * model path in `portraits.txt`. Copying the cosmetic model's portrait block onto the
 * vanilla model key restores its official camera position, angles, lighting, background,
 * and activity.
 */
export function remapHeroPortraits(
  stockText: string,
  remaps: Iterable<HeroPortraitRemap>,
  options: RemapHeroPortraitsOptions = {}
): Buffer | null {
  const remapList = [...remaps]
  if (remapList.length === 0) return null

  const stock = parseVdf(stockText)
  if (stock.key.toLowerCase() !== 'portraits') return null

  const entriesByKey = new Map(stock.root.entries.map((entry) => [normalizeModelKey(entry.key), entry]))
  const splices: Splice[] = []
  const additions: string[] = []
  const handledBases = new Set<string>()
  const eol = detectEol(stockText)

  for (const { baseModel, vanillaModel, overrideModel, overrideBlock } of remapList) {
    const baseKey = normalizeModelKey(baseModel)
    const overrideKey = normalizeModelKey(overrideModel)
    if (!baseKey || (!overrideKey && !overrideBlock) || (!overrideBlock && baseKey === overrideKey) || handledBases.has(baseKey)) continue

    const officialEntry = overrideKey ? entriesByKey.get(overrideKey) : undefined
    const officialNode = officialEntry && isNode(officialEntry.value) ? officialEntry.value : undefined

    let sourceNode = overrideBlock ? parseVdf(overrideBlock).root : undefined
    let rawReplacement = overrideBlock
    if (!sourceNode) {
      if (!officialEntry || !officialNode) continue
      sourceNode = officialNode
      rawReplacement = stockText.slice(officialEntry.valueStart, officialEntry.valueEnd)
    }
    handledBases.add(baseKey)

    const target = entriesByKey.get(baseKey)
    if (!target) {
      const vanillaEntry = vanillaModel ? entriesByKey.get(normalizeModelKey(vanillaModel)) : undefined
      if (vanillaEntry && isNode(vanillaEntry.value)) {
        const merged = cloneNode(sourceNode)
        resolvePortraitBackground(merged, vanillaEntry.value, {
          official: officialNode,
          stagedBackgrounds: options.stagedBackgrounds
        })
        additions.push(`\t"${baseModel.replace(/\\/g, '/')}"${eol}\t${serializeValue(merged, 1, eol)}${eol}`)
      } else {
        const replacement = overrideBlock ? serializeValue(sourceNode, 1, eol) : rawReplacement!
        additions.push(`\t"${baseModel.replace(/\\/g, '/')}"${eol}\t${replacement}${eol}`)
      }
    } else if (isNode(target.value)) {
      const merged = cloneNode(sourceNode)
      resolvePortraitBackground(merged, target.value, {
        official: officialNode,
        stagedBackgrounds: options.stagedBackgrounds
      })
      const mergedText = serializeValue(merged, 1, eol)
      if (serializeValue(target.value, 1, eol) !== mergedText) {
        splices.push({ start: target.valueStart, end: target.valueEnd, text: mergedText })
      }
    }
  }

  if (additions.length) {
    const end = stock.root.end - 1
    splices.push({ start: end, end, text: `${eol}${additions.join('')}` })
  }

  return splices.length ? Buffer.from(applySplices(stockText, splices), 'utf8') : null
}

/**
 * Normalize `portrait_game` modifiers inside overlay-patched `items_game.txt` item blocks so
 * runtime HUD portrait overrides stay consistent with `portraits.txt`.
 */
export function normalizePortraitGameModifiers(
  schemaContent: string,
  stockPortraitsText: string,
  targetIds: ReadonlySet<string>,
  options: NormalizePortraitGameOptions = {}
): string {
  if (targetIds.size === 0 || !stockPortraitsText) return schemaContent

  const stock = parseVdf(stockPortraitsText)
  if (stock.key.toLowerCase() !== 'portraits') return schemaContent
  const stockByKey = new Map(stock.root.entries.map((entry) => [normalizeModelKey(entry.key), entry]))

  const blocks = readItemsSection(schemaContent).blocks
  const eol = detectEol(schemaContent)
  const splices: Splice[] = []

  for (const id of targetIds) {
    const span = blocks.get(id)
    if (!span) continue
    const blockText = schemaContent.slice(span.start, span.end)
    if (!blockText.includes('portrait_game')) continue

    const root = parseVdf(blockText).root
    const visuals = getNode(root, 'visuals')
    if (!visuals || visuals.opaque) continue

    let blockChanged = false
    for (const entry of assetModifiers(visuals)) {
      if (!isNode(entry.value) || getString(entry.value, 'type') !== 'portrait_game') continue
      const asset = getString(entry.value, 'asset')
      if (!asset) continue
      const assetKey = normalizeModelKey(asset)
      const stockEntry = stockByKey.get(assetKey)
      if (!stockEntry || !isNode(stockEntry.value)) continue
      const modNode = getNode(entry.value, 'modifier')
      if (!modNode || modNode.opaque) continue
      const officialModel = options.officialModelByAsset?.get(assetKey)
      const officialEntry = officialModel ? stockByKey.get(normalizeModelKey(officialModel)) : undefined
      const officialNode = officialEntry && isNode(officialEntry.value) ? officialEntry.value : undefined
      if (
        resolvePortraitBackground(modNode, stockEntry.value, {
          official: officialNode,
          stagedBackgrounds: options.stagedBackgrounds
        })
      ) {
        blockChanged = true
      }
    }

    if (blockChanged) {
      splices.push({ start: span.start, end: span.end, text: serializeValue(root, 2, eol) })
    }
  }

  return splices.length ? applySplices(schemaContent, splices) : schemaContent
}
