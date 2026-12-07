import type { SchemaIndex } from '../../src/main/services/modifier/schema'
import type { ArmoryCheckFinding, ArmoryJsonItem, ArmoryJsonSlot } from './armoryCatalog.types'
import { type OtherArmory, otherArmoryTargetFor } from './otherArmoryTargets'
import { chooseCanonicalMod, dedupeSlotMods, toMod } from './otherArmoryEntries'

/**
 * Compare `data/other_armory.json` with `items_game.txt` and report duplicate, missing, or unknown items.
 */
export function collectOtherArmoryFindings(other: OtherArmory, schema: SchemaIndex): ArmoryCheckFinding[] {
  const findings: ArmoryCheckFinding[] = []
  const existingIds = new Set<number>()
  const slotIndex = new Map<string, ArmoryJsonSlot>()

  for (const [categoryKey, category] of Object.entries(other)) {
    for (const slot of category.slots ?? []) {
      const slotKey = `${categoryKey}/${slot.slot}`
      slotIndex.set(slotKey, slot)
      const byId = new Map<number, ArmoryJsonItem[]>()
      for (const mod of slot.mods) {
        if (typeof mod.id !== 'number') {
          findings.push({
            level: 'error',
            where: `${slotKey} "${mod.name}"`,
            message: 'item has no numeric schema id'
          })
          continue
        }
        existingIds.add(mod.id)
        const group = byId.get(mod.id)
        if (group) group.push(mod)
        else byId.set(mod.id, [mod])
        if (!schema.items.has(String(mod.id))) {
          findings.push({
            level: 'error',
            where: `${slotKey} #${mod.id} "${mod.name}"`,
            message: 'item id does not exist in items_game.txt'
          })
        }
      }

      for (const [id, group] of byId) {
        if (group.length <= 1) continue
        const canonical = chooseCanonicalMod(group, schema.items.get(String(id)))
        findings.push({
          level: 'error',
          where: `other_armory:${slotKey} #${id}`,
          message: `lists ${group.length} rows for #${id} (should collapse to "${canonical.name}")`,
          repair: () => {
            dedupeSlotMods(slot, schema)
          }
        })
      }
    }
  }

  for (const item of schema.items.values()) {
    const id = Number(item.id)
    if (!Number.isFinite(id) || existingIds.has(id)) continue
    const target = otherArmoryTargetFor(item)
    if (!target) continue
    const slotKey = `${target.category}/${target.slot}`
    const slot = slotIndex.get(slotKey)
    if (!slot) continue

    const mod = toMod(item)
    findings.push({
      level: 'error',
      where: `other_armory:${slotKey}`,
      message: `missing #${mod.id} "${mod.name}" from items_game.txt`,
      repair: () => {
        if (slot.mods.some((existing) => existing.id === mod.id)) return
        slot.mods.push(mod)
        slot.mods.sort((a, b) => a.name.localeCompare(b.name, 'en'))
      }
    })
  }

  return findings
}
