import {
  applySplices,
  cloneNode,
  detectEol,
  getNode,
  getString,
  isNode,
  parseVdf,
  removeKey,
  serializeValue,
  setEntry,
  type Splice,
  type VdfNode
} from '../modifier/vdf'
import { assetModifiers } from '../modifier/visuals'
import { readItemsSection } from '../pipeline/itemsGamePatcher'

export const HERO_PORTRAITS_PATH = 'scripts/npc/portraits.txt'
export const HERO_PORTRAITS_CARD_PATH = 'scripts/npc/portraits_card.txt'

const PORTRAIT_BG_COLOR_KEYS = [
  'PortraitBackgroundColor1',
  'PortraitBackgroundColor2',
  'PortraitBackgroundColor3',
  'PortraitBackgroundColor4'
] as const

export interface HeroPortraitRemap {
  /** Canonical hero name (e.g. `phantom_assassin`), used to remap `npc_dota_hero_<hero>` in `portraits_card.txt`. */
  hero?: string
  /** Vanilla hero root model path (e.g. `models/heroes/axe/axe.vmdl`). */
  baseModel: string
  /** Cosmetic entity_model path whose camera/lighting block should be copied (e.g. `models/items/axe/ti9_jungle_axe/axe_bare.vmdl`). */
  overrideModel: string
  /**
   * Optional explicit VDF portrait block (e.g. from an overlay's `items_patch.txt` `portrait_game`
   * modifier). When provided, this takes precedence over Valve's stock `portraits.txt` entry.
   */
  overrideBlock?: string
}

function normalizeModelKey(modelPath: string): string {
  return modelPath.replace(/\\/g, '/').toLowerCase()
}

function isNeutralWhiteColor(value: string | undefined): boolean {
  if (!value) return false
  const parts = value.trim().split(/\s+/)
  if (parts.length !== 3) return false
  return parts.every((part) => {
    const n = Number(part)
    return Number.isFinite(n) && Math.abs(n - 1) < 1e-4
  })
}

function hasNeutralWhiteTint(node: VdfNode): boolean {
  return (
    isNeutralWhiteColor(getString(node, 'PortraitBackgroundColor1')) &&
    isNeutralWhiteColor(getString(node, 'PortraitBackgroundColor2')) &&
    isNeutralWhiteColor(getString(node, 'PortraitBackgroundColor3'))
  )
}

function hasNonWhiteStockColors(node: VdfNode): boolean {
  return PORTRAIT_BG_COLOR_KEYS.some((key) => {
    const val = getString(node, key)
    return val !== undefined && !isNeutralWhiteColor(val)
  })
}

/**
 * Preserve the vanilla hero's `PortraitBackgroundTexture` for reconnect safety, and restore
 * its matching `PortraitBackgroundColor1..4` whenever the texture was switched back to vanilla
 * or when a tinted vanilla texture (e.g. Dragon Knight's `portraitbackground_gradient_btm.vmat`)
 * would otherwise inherit a painted Persona/Arcana's neutral-white (`1 1 1`) tint.
 */
export function preserveVanillaPortraitBackground(merged: VdfNode, vanilla: VdfNode): boolean {
  const stockBg = getString(vanilla, 'PortraitBackgroundTexture')
  if (!stockBg) return false

  let changed = false
  const sourceBg = getString(merged, 'PortraitBackgroundTexture')
  const textureChanged = !sourceBg || normalizeModelKey(sourceBg) !== normalizeModelKey(stockBg)
  if (textureChanged) {
    setEntry(merged, 'PortraitBackgroundTexture', stockBg)
    changed = true
  }

  // Restore vanilla tint colors when we switched the background texture back to vanilla,
  // or when an overlay patch already swapped the texture to vanilla but left neutral-white
  // (`1 1 1`) tint values from a pre-painted Persona/Arcana texture.
  const shouldRestoreColors = textureChanged || (hasNeutralWhiteTint(merged) && hasNonWhiteStockColors(vanilla))
  if (shouldRestoreColors) {
    for (const key of PORTRAIT_BG_COLOR_KEYS) {
      const stockColor = getString(vanilla, key)
      const currentColor = getString(merged, key)
      if (stockColor !== undefined) {
        if (currentColor !== stockColor) {
          setEntry(merged, key, stockColor)
          changed = true
        }
      } else if (currentColor !== undefined) {
        removeKey(merged, key)
        changed = true
      }
    }
  }

  return changed
}

/**
 * Remap in-game HUD portrait entries in Valve's `scripts/npc/portraits.txt` for heroes
 * whose root `.vmdl_c` is replaced on disk (e.g. Axe Unleashed, Arcanas, Personas).
 *
 * Because SkinForge replaces the vanilla root model file on disk for reconnect safety
 * rather than relying on `entity_model` at runtime, Dota 2 looks up the hero's vanilla
 * model path in `portraits.txt`. Copying the cosmetic model's portrait block onto the
 * vanilla model key restores its official camera position, angles, lighting, and activity.
 *
 * Crucially, we preserve the vanilla hero's `PortraitBackgroundTexture` when present:
 * Arcana/Persona background `.vmat` materials (e.g. `portraitbackground_windrunner_arcana.vmat`,
 * `portraitbackground_davion.vmat`) are not precached by the server for vanilla heroes and
 * turn solid black on reconnect if referenced directly.
 */
export function remapHeroPortraits(stockText: string, remaps: Iterable<HeroPortraitRemap>): Buffer | null {
  const remapList = [...remaps]
  if (remapList.length === 0) return null

  const stock = parseVdf(stockText)
  if (stock.key.toLowerCase() !== 'portraits') return null

  const entriesByKey = new Map(stock.root.entries.map((entry) => [normalizeModelKey(entry.key), entry]))
  const splices: Splice[] = []
  const additions: string[] = []
  const handledBases = new Set<string>()
  const eol = detectEol(stockText)

  for (const { baseModel, overrideModel, overrideBlock } of remapList) {
    const baseKey = normalizeModelKey(baseModel)
    const overrideKey = normalizeModelKey(overrideModel)
    if (!baseKey || (!overrideKey && !overrideBlock) || (!overrideBlock && baseKey === overrideKey) || handledBases.has(baseKey)) continue

    let sourceNode = overrideBlock ? parseVdf(overrideBlock).root : undefined
    let rawReplacement = overrideBlock
    if (!sourceNode) {
      const source = entriesByKey.get(overrideKey)
      if (!source || !isNode(source.value)) continue
      sourceNode = source.value
      rawReplacement = stockText.slice(source.valueStart, source.valueEnd)
    }
    handledBases.add(baseKey)

    const target = entriesByKey.get(baseKey)
    if (!target) {
      const replacement = overrideBlock ? serializeValue(sourceNode, 1, eol) : rawReplacement!
      additions.push(`\t"${baseModel.replace(/\\/g, '/')}"${eol}\t${replacement}${eol}`)
    } else if (isNode(target.value)) {
      const merged = cloneNode(sourceNode)
      preserveVanillaPortraitBackground(merged, target.value)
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
 * Remap hero card portrait entries in Valve's `scripts/npc/portraits_card.txt`.
 *
 * `portraits_card.txt` keys heroes by unit name (`npc_dota_hero_<hero>`), while persona
 * overrides are keyed either by model path (e.g. PA Persona) or `npc_dota_hero_<hero>_persona1`
 * (e.g. Invoker, DK, Mirana), or live only in `portraits.txt` (e.g. CM Wolf, Pudge, AM).
 * Copying the persona/arcana portrait block onto `npc_dota_hero_<hero>` keeps the HUD
 * portrait camera framed properly when the root `.vmdl_c` is swapped on disk.
 */
export function remapHeroPortraitCards(
  stockCardText: string,
  stockPortraitsText: string,
  remaps: Iterable<HeroPortraitRemap>
): Buffer | null {
  const remapList = [...remaps]
  if (remapList.length === 0) return null

  const card = parseVdf(stockCardText)
  const cardKey = card.key.toLowerCase()
  if (cardKey !== 'dotacardportraitinfo' && cardKey !== 'portraits') return null

  const portraits = parseVdf(stockPortraitsText)
  const cardByKey = new Map(card.root.entries.map((entry) => [normalizeModelKey(entry.key), entry]))
  const portraitsByKey =
    portraits.key.toLowerCase() === 'portraits'
      ? new Map(portraits.root.entries.map((entry) => [normalizeModelKey(entry.key), entry]))
      : new Map()

  const splices: Splice[] = []
  const handledHeroes = new Set<string>()
  const eol = detectEol(stockCardText)

  for (const { hero, overrideModel, overrideBlock } of remapList) {
    if (!hero || (!overrideModel && !overrideBlock)) continue
    const heroKey = `npc_dota_hero_${hero.toLowerCase()}`
    if (handledHeroes.has(heroKey)) continue

    const target = cardByKey.get(heroKey)
    if (!target || !isNode(target.value)) continue

    let sourceNode = overrideBlock ? parseVdf(overrideBlock).root : undefined
    if (!sourceNode) {
      const overrideKey = normalizeModelKey(overrideModel)
      const isPersonaModel = /persona|invoker_kid/i.test(overrideKey)

      let sourceEntry = cardByKey.get(overrideKey)
      if (!sourceEntry || !isNode(sourceEntry.value)) {
        sourceEntry = isPersonaModel ? cardByKey.get(`${heroKey}_persona1`) : undefined
      }
      if (!sourceEntry || !isNode(sourceEntry.value)) {
        sourceEntry = portraitsByKey.get(overrideKey)
      }
      if (!sourceEntry || !isNode(sourceEntry.value)) continue
      sourceNode = sourceEntry.value
    }

    handledHeroes.add(heroKey)
    const merged = cloneNode(sourceNode)
    preserveVanillaPortraitBackground(merged, target.value)
    const mergedText = serializeValue(merged, 1, eol)
    if (serializeValue(target.value, 1, eol) !== mergedText) {
      splices.push({ start: target.valueStart, end: target.valueEnd, text: mergedText })
    }
  }

  return splices.length ? Buffer.from(applySplices(stockCardText, splices), 'utf8') : null
}

/**
 * Normalize `portrait_game` modifiers inside overlay-patched `items_game.txt` item blocks so
 * runtime HUD portrait overrides stay consistent with `portraits.txt`: keep the vanilla
 * hero's reconnect-safe `PortraitBackgroundTexture` and its matching `PortraitBackgroundColor1..4`.
 */
export function normalizePortraitGameModifiers(schemaContent: string, stockPortraitsText: string, targetIds: ReadonlySet<string>): string {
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
      const stockEntry = stockByKey.get(normalizeModelKey(asset))
      if (!stockEntry || !isNode(stockEntry.value)) continue
      const modNode = getNode(entry.value, 'modifier')
      if (!modNode || modNode.opaque) continue
      if (preserveVanillaPortraitBackground(modNode, stockEntry.value)) {
        blockChanged = true
      }
    }

    if (blockChanged) {
      splices.push({ start: span.start, end: span.end, text: serializeValue(root, 2, eol) })
    }
  }

  return splices.length ? applySplices(schemaContent, splices) : schemaContent
}
