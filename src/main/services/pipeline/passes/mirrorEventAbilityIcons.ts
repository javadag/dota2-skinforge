/**
 * Mirrors `ability_icon` modifiers onto renamed event-mode ability IDs (such as Midway Madness's
 * `dark_carnival` `*_dc` and `darkcarnival_*` ability overrides).
 *
 * Valve's custom event mode renames hero abilities in `npc_heroes_custom.txt` (e.g.
 * `sniper_headshot` -> `sniper_headshot_dc`), and Dota 2 matches `ability_icon` modifiers by
 * ability entity name rather than `AbilityTextureName`. Appending matching aliases on patched
 * items makes cosmetic and user-overridden icons work in event mode while remaining harmless in
 * standard matches.
 */

import fs from 'node:fs'
import path from 'node:path'
import { getHeroAbilitySlots, readAbilityIconModifiers } from '../../assets/abilityIconResolver'
import type { VpkIndex } from '../../dota/vpkService'
import { readItemsSection } from '../../modifier/itemBlocks'
import {
  applySplices,
  cloneNode,
  detectEol,
  getNode,
  getString,
  isNode,
  parseVdf,
  serializeValue,
  setEntry,
  type Splice,
  type VdfNode
} from '../../modifier/vdf'
import { mergeAssetModifiers } from '../../modifier/visuals'

const EVENT_ADDON_HERO_FILES = [path.join('dark_carnival', 'scripts', 'npc', 'npc_heroes_custom.txt')]

export function buildEventAbilityAliases(stock: VpkIndex, customHeroesTexts?: readonly string[]): Map<string, Set<string>> {
  const texts: string[] = []
  if (customHeroesTexts) {
    texts.push(...customHeroesTexts)
  } else {
    const addonsDir = path.resolve(stock.dir, '..', 'dota_addons')
    for (const rel of EVENT_ADDON_HERO_FILES) {
      const fullPath = path.join(addonsDir, rel)
      if (!fs.existsSync(fullPath)) continue
      try {
        texts.push(fs.readFileSync(fullPath, 'utf8'))
      } catch {
        // Ignore unreadable addon files so standard builds never fail.
      }
    }
  }

  const aliases = new Map<string, Set<string>>()
  const heroSlotsCache = new Map<string, Map<number, string>>()

  for (const text of texts) {
    const { root } = parseVdf(text)
    const heroesNode = getNode(root, 'DOTAHeroes') ?? root
    if (heroesNode.opaque) continue
    for (const entry of heroesNode.entries) {
      if (!isNode(entry.value)) continue
      const overrideHero = getString(entry.value, 'override_hero')?.toLowerCase()
      if (!overrideHero?.startsWith('npc_dota_hero_')) continue
      const hero = overrideHero.slice('npc_dota_hero_'.length)
      let slotToVanilla = heroSlotsCache.get(hero)
      if (!slotToVanilla) {
        slotToVanilla = new Map(getHeroAbilitySlots(stock, hero).map(({ slot, id }) => [slot, id]))
        heroSlotsCache.set(hero, slotToVanilla)
      }
      if (!slotToVanilla.size) continue

      for (const { key, value } of entry.value.entries) {
        const match = /^Ability(\d+)$/i.exec(key)
        if (!match || typeof value !== 'string' || !/^\w+$/.test(value) || /^(?:generic_hidden|special_bonus_)/i.test(value)) continue
        const vanilla = slotToVanilla.get(Number(match[1]))
        const custom = value.toLowerCase()
        if (!vanilla || custom === vanilla) continue
        let targets = aliases.get(vanilla)
        if (!targets) {
          targets = new Set<string>()
          aliases.set(vanilla, targets)
        }
        targets.add(custom)
      }
    }
  }

  return aliases
}

export function mirrorEventAbilityIcons(
  content: string,
  stock: VpkIndex,
  targetIds: ReadonlySet<string>,
  customHeroesTexts?: readonly string[]
): { content: string; targets: string[] } {
  if (!targetIds.size) return { content, targets: [] }
  const aliases = buildEventAbilityAliases(stock, customHeroesTexts)
  if (!aliases.size) return { content, targets: [] }

  const { blocks } = readItemsSection(content)
  const eol = detectEol(content)
  const edits: Splice[] = []
  const modifiedTargets: string[] = []

  for (const id of targetIds) {
    const span = blocks.get(id)
    if (!span) continue
    const { root } = parseVdf(content.slice(span.start, span.end))
    const redirects = readAbilityIconModifiers(getNode(root, 'visuals'))
    if (!redirects.length) continue

    const existingAbilities = new Set(redirects.map((r) => r.ability))
    const mirrored: VdfNode[] = []
    for (const redirect of redirects) {
      const eventNames = aliases.get(redirect.ability)
      if (!eventNames) continue
      for (const eventAbility of eventNames) {
        if (existingAbilities.has(eventAbility)) continue
        const copy = cloneNode(redirect.node)
        setEntry(copy, 'asset', eventAbility)
        mirrored.push(copy)
        existingAbilities.add(eventAbility)
      }
    }
    if (!mirrored.length) continue

    mergeAssetModifiers(root, mirrored)
    edits.push({ start: span.start, end: span.end, text: serializeValue(root, 2, eol) })
    modifiedTargets.push(id)
  }

  return { content: applySplices(content, edits), targets: modifiedTargets }
}
