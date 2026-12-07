import { checkArmoryItemPlacement } from './checkArmoryItemPlacement'

/**
 * Armory/schema consistency checks, kept separate from the CLI so they stay testable.
 *
 * `data/heroes_armory.json` is a generated snapshot of which cosmetic belongs in which slot for
 * which hero. Valve re-slots items with no announcement — Legion Commander's arcana moved from
 * her blades to a `hero_base` item while the armory kept listing it under `weapon`, so the UI
 * offered "Blades of Voth Domosh" twice in the weapon picker. These checks catch that class of
 * drift between a shipped armory and the `items_game.txt` it was built from.
 *
 * The slot mapping lives here too, so the builder and the checker can never disagree about
 * which schema slot an item belongs to.
 */

import { getCanonicalHero } from '../../src/shared/armory/heroAliases'
import { isHeroAttribute } from '../../src/shared/armory/armoryIdentifiers'
import type { HeroAttribute } from '../../src/shared/armory/armory.types'
import type { SchemaIndex } from '../../src/main/services/modifier/schema'

import type { ArmoryCheckFinding, ArmoryJsonItem, ArmoryJsonSlot, HeroesArmoryJson } from './armoryCatalog.types'

/**
 * Compare a shipped armory with the schema.
 *
 * Error-level findings are drift the armory must not contain and that we can repair.
 * Info-level findings are reported but never touched, because they may be deliberate.
 */
export function collectArmoryFindings(
  armory: HeroesArmoryJson,
  schema: SchemaIndex,
  gameAttributes?: Map<string, HeroAttribute>
): ArmoryCheckFinding[] {
  const findings: ArmoryCheckFinding[] = []
  const unmatchedOwners: string[] = []

  for (const ownerKey of Object.keys(armory)) {
    const entry = armory[ownerKey]
    const slots = entry?.slots
    if (!Array.isArray(slots)) {
      findings.push({ level: 'error', where: ownerKey, message: 'owner has no slots array' })
      continue
    }
    if (!schema.defaults.has(ownerKey) && !schema.defaults.has(getCanonicalHero(ownerKey))) unmatchedOwners.push(ownerKey)

    // Attribute: insist on the game's value when we can read one, and only report an
    // absence as drift when there is nothing to fill it from — otherwise a build run
    // without a game install would refuse to write its own output.
    // Cast to `string | undefined` because raw JSON may hold an invalid attribute value before repair.
    const attribute: string | undefined = entry.attribute
    const gameAttribute = gameAttributes?.get(getCanonicalHero(entry.tag ?? ownerKey))
    if (!attribute) {
      if (gameAttribute) {
        findings.push({
          level: 'error',
          where: ownerKey,
          message: `has no attribute (the game says ${gameAttribute})`,
          repair: () => {
            entry.attribute = gameAttribute
          }
        })
      } else {
        findings.push({
          level: 'info',
          where: ownerKey,
          message: gameAttributes ? 'the game declares no attribute for it' : 'no game install to read attributes from'
        })
      }
    } else if (!isHeroAttribute(attribute)) {
      findings.push({
        level: 'error',
        where: ownerKey,
        message: `attribute "${attribute}" is not one of str/agi/int/uni`
      })
    } else if (gameAttribute && gameAttribute !== attribute) {
      findings.push({
        level: 'error',
        where: ownerKey,
        message: `attribute is "${attribute}" but the game says "${gameAttribute}"`,
        repair: () => {
          entry.attribute = gameAttribute
        }
      })
    }

    const slotById = new Map<string, ArmoryJsonSlot>()
    for (const slot of slots) {
      if (!slot?.slot) {
        findings.push({ level: 'error', where: ownerKey, message: 'slot without a name' })
        continue
      }
      if (slotById.has(slot.slot)) {
        findings.push({
          level: 'error',
          where: `${ownerKey}.${slot.slot}`,
          message: 'slot listed twice',
          repair: () => {
            entry.slots = (entry.slots ?? []).filter((s) => s !== slot)
          }
        })
      }
      slotById.set(slot.slot, slot)

      if (!Array.isArray(slot.mods) || slot.mods.length === 0) {
        findings.push({
          level: 'error',
          where: `${ownerKey}.${slot.slot}`,
          message: 'slot has no items',
          repair: () => {
            entry.slots = (entry.slots ?? []).filter((s) => s !== slot)
          }
        })
        continue
      }

      // The same id twice in one slot is only legal when the names differ: those are style
      // variants ("X" and "X - Distinguished"), which share an id by design.
      const seen = new Map<string, ArmoryJsonItem>()
      for (const mod of slot.mods) {
        if (typeof mod?.id !== 'number' || !mod?.name) {
          findings.push({
            level: 'error',
            where: `${ownerKey}.${slot.slot}`,
            message: 'item without an id or name',
            repair: () => {
              slot.mods = slot.mods.filter((m) => m !== mod)
            }
          })
          continue
        }
        const key = `${mod.id}:${mod.name}`
        if (seen.has(key)) {
          findings.push({
            level: 'error',
            where: `${ownerKey}.${slot.slot} #${mod.id} "${mod.name}"`,
            message: 'listed twice in the same slot',
            repair: () => {
              slot.mods = slot.mods.filter((m) => m !== mod)
            }
          })
        } else {
          seen.set(key, mod)
        }
      }
    }

    checkArmoryItemPlacement(ownerKey, entry, slots, slotById, schema, findings)
  }

  if (unmatchedOwners.length > 0) {
    findings.push({
      level: 'info',
      where: `${unmatchedOwners.length} owner(s)`,
      message: `no matching hero or category in items_game.txt (announcer bundles and the like): ${unmatchedOwners
        .slice(0, 8)
        .join(', ')}${unmatchedOwners.length > 8 ? ', ...' : ''}`
    })
  }

  return findings
}

export function armoryEntryCount(armory: HeroesArmoryJson): number {
  return Object.values(armory).reduce((total, owner) => total + (owner.slots ?? []).reduce((n, slot) => n + (slot.mods?.length ?? 0), 0), 0)
}
