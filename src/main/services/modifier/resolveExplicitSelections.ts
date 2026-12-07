import { resolveCosmeticStyle } from '../../../shared/armory/itemStyles'
import { defaultFor, itemByName, type SchemaIndex, type SchemaItem } from './schema'
import type { CustomizationsMap, PatchReason, SkippedSelection } from './plan'

function styleOf(customizations: CustomizationsMap, hero: string, slot: string, rawName?: string): number {
  const style = customizations?.[hero]?.[slot]?.style ?? customizations?.[hero.toLowerCase()]?.[slot]?.style
  return resolveCosmeticStyle(rawName, style)
}

export interface Claim {
  item: SchemaItem
  style: number
  reason: PatchReason
}

function isExpectedSlotAlias(selectedSlot: string, declaredSlot: string): boolean {
  if (selectedSlot === declaredSlot) return true
  if (selectedSlot === 'persona' && declaredSlot === 'persona_selector') return true
  if (selectedSlot === 'persona_selector' && declaredSlot === 'persona') return true
  const personaSelectedMatch = /^persona_(.+)$/.exec(selectedSlot)
  if (personaSelectedMatch && declaredSlot === `${personaSelectedMatch[1]}_persona_1`) return true
  const personaDeclaredMatch = /^(.+)_persona_\d+$/.exec(declaredSlot)
  if (personaDeclaredMatch && selectedSlot === `persona_${personaDeclaredMatch[1]}`) return true
  return false
}

export function resolveExplicitSelections(
  schema: SchemaIndex,
  hero: string,
  heroTag: string,
  selections: Record<string, string>,
  customizations: CustomizationsMap,
  selfBaseItem: boolean,
  skipped: SkippedSelection[],
  warnings: string[]
): Map<string, Claim> {
  const claims = new Map<string, Claim>()
  // 1. Explicit selections.
  for (const [slot, rawName] of Object.entries(selections)) {
    if (typeof rawName !== 'string') continue
    const name = rawName.trim()
    if (!name || /official base/i.test(name) || name.toLowerCase() === 'default') continue

    let item = itemByName(schema, rawName) ?? itemByName(schema, name)
    if (!item) {
      const cleanName = name
        .replace(/\s*-\s*Style\s*\d+/i, '')
        .replace(/\s+Style\s*\d+/i, '')
        .trim()
      if (cleanName !== name) {
        item = itemByName(schema, cleanName)
      }
      if (!item) {
        const dashIndex = name.lastIndexOf(' - ')
        if (dashIndex > 0) {
          const baseName = name.slice(0, dashIndex).trim()
          item = itemByName(schema, baseName)
        }
      }
    }
    if (!item) {
      skipped.push({ hero, slot, itemName: name, reason: 'not found in items_game.txt' })
      continue
    }

    // The item's own declared slot wins when the hero has a default for it. The UI armory
    // and the schema can disagree: after Valve migrated Legion Commander's arcana from her
    // blades to a `hero_base` item, the shipped armory still listed it under `weapon`, so
    // acting on the requested slot wrote the arcana onto the weapon default instead of the
    // base. Slot-less items (music packs, wards, ...) declare nothing, so the requested slot
    // is used for them.
    const declaredSlot = item.slot && defaultFor(schema, hero, item.slot) ? item.slot : undefined
    let targetSlot = declaredSlot ?? slot
    let target = defaultFor(schema, hero, targetSlot)
    if (!target && !declaredSlot && item.resolvedSlot) {
      target = defaultFor(schema, hero, item.resolvedSlot)
      targetSlot = item.resolvedSlot
    }
    if (!target && selfBaseItem) {
      target = item
    }
    if (!target) {
      skipped.push({ hero, slot, itemName: name, reason: `no ${hero} default item for slot "${targetSlot}"` })
      continue
    }
    if (declaredSlot && declaredSlot !== slot) {
      if (!isExpectedSlotAlias(slot, declaredSlot)) {
        warnings.push(`${name}: declared as slot "${declaredSlot}" but selected under "${slot}"; applied to "${declaredSlot}".`)
      }
    }
    claims.set(targetSlot, { item, style: styleOf(customizations, heroTag, slot, rawName), reason: 'requested' })
  }

  return claims
}
