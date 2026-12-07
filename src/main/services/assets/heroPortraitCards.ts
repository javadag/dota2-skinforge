import { parseVdf, type Splice, detectEol, isNode, cloneNode, serializeValue, applySplices } from '../modifier/vdf'
import { normalizeModelKey, resolvePortraitBackground, type HeroPortraitRemap } from './portraitBackground'

export interface RemapHeroPortraitCardsOptions {
  /** Lowercased VPK paths of staged `.vmat_c` files (e.g. Windrunner Arcana `valveCopies`). */
  stagedBackgrounds?: ReadonlySet<string>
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
  remaps: Iterable<HeroPortraitRemap>,
  options: RemapHeroPortraitCardsOptions = {}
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

    const overrideKey = normalizeModelKey(overrideModel)
    const isPersonaModel = /persona|invoker_kid/i.test(overrideKey)
    let officialEntry = overrideKey ? cardByKey.get(overrideKey) : undefined
    if (!officialEntry || !isNode(officialEntry.value)) {
      officialEntry = isPersonaModel ? cardByKey.get(`${heroKey}_persona1`) : undefined
    }
    if (!officialEntry || !isNode(officialEntry.value)) {
      officialEntry = overrideKey ? portraitsByKey.get(overrideKey) : undefined
    }
    const officialNode = officialEntry && isNode(officialEntry.value) ? officialEntry.value : undefined

    const sourceNode = overrideBlock ? parseVdf(overrideBlock).root : officialNode
    if (!sourceNode) continue

    handledHeroes.add(heroKey)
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

  return splices.length ? Buffer.from(applySplices(stockCardText, splices), 'utf8') : null
}
