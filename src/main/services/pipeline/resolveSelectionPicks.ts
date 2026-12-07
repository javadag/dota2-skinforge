import { resolveCosmeticStyle } from '../../../shared/armory/itemStyles'
import * as armoryService from '../assets/armoryService'
import * as cosmeticAssets from '../assets/cosmeticAssets'
import * as modifier from '../modifier'
import type { SelectionPick, SelectionReport } from './selectionPack.types'

export interface ResolvedPick {
  hero: string
  slot: string
  id: number
}

export function resolveSelectionPicks(
  picks: SelectionPick[],
  schema: modifier.SchemaIndex,
  manifest: cosmeticAssets.CosmeticAssetsManifest,
  personaSlotsOnlyIds: Set<number>
) {
  const equipped: Record<string, Record<string, string>> = {}
  const customizations: Record<string, Record<string, { style?: number }>> = {}
  const unresolved: SelectionReport['skipped'] = []
  const resolvedIds = new Set<number>()
  const itemStylesMap = new Map<number, number>()
  const prismaticColorsMap = new Map<number, string>()
  const overlayPicks: ResolvedPick[] = []
  const resolvedPickEntries: ResolvedPick[] = []

  for (const pick of picks) {
    const id = armoryService.resolveModId(pick.hero, pick.slot, pick.item)
    if (!id) {
      unresolved.push({ hero: pick.hero, slot: pick.slot, itemName: pick.item, reason: 'not found in the armory' })
      continue
    }
    const item = schema.items.get(String(id))
    if (!item) {
      unresolved.push({ hero: pick.hero, slot: pick.slot, itemName: pick.item, reason: `item ${id} not in the schema` })
      continue
    }
    resolvedIds.add(id)
    const canonicalHero = modifier.ownerFor(schema, pick.hero) ?? pick.hero
    resolvedPickEntries.push({ hero: canonicalHero, slot: pick.slot, id })
    ;(equipped[pick.hero] ??= {})[pick.slot] = item.name

    const resolvedStyle = resolveCosmeticStyle(pick.item, pick.style)
    ;(customizations[pick.hero] ??= {})[pick.slot] = { style: resolvedStyle }
    itemStylesMap.set(id, resolvedStyle)
    if (pick.prismaticColor) prismaticColorsMap.set(id, pick.prismaticColor)

    const overlay = cosmeticAssets.entryFor(id, manifest)
    if ((overlay && !overlay.resourcesOnly) || personaSlotsOnlyIds.has(id)) {
      overlayPicks.push({ hero: canonicalHero, slot: pick.slot, id })
    }
  }

  // Picking a Persona wearable can activate its selector without a separate armory pick.
  for (const [heroTag, slots] of Object.entries(equipped)) {
    const hero = modifier.ownerFor(schema, heroTag)
    if (!hero) continue
    const items = Object.values(slots).map((name) => modifier.itemByName(schema, name))
    if (items.some((item) => item?.resolvedSlot === 'persona_selector')) continue
    if (!items.some((item) => item && modifier.isPersonaSlot(item.resolvedSlot))) continue
    const selectorId = Number(modifier.personaItemFor(schema, hero)?.id)
    if (!personaSlotsOnlyIds.has(selectorId)) continue
    resolvedIds.add(selectorId)
    overlayPicks.push({ hero, slot: 'persona_selector', id: selectorId })
  }

  return { equipped, customizations, unresolved, resolvedIds, itemStylesMap, prismaticColorsMap, overlayPicks, resolvedPickEntries }
}
