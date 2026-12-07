import { armorySlotFor } from './armorySlots'
import type { SchemaIndex } from '../../src/main/services/modifier/schema'
import type { ArmoryCheckFinding, ArmoryJsonItem, ArmoryJsonSlot, HeroArmoryJsonEntry } from './armoryCatalog.types'

export function checkArmoryItemPlacement(
  ownerKey: string,
  entry: HeroArmoryJsonEntry,
  slots: ArmoryJsonSlot[],
  slotById: ReadonlyMap<string, ArmoryJsonSlot>,
  schema: SchemaIndex,
  findings: ArmoryCheckFinding[]
): void {
  // Which slots each item id currently appears in, so duplicates and mis-filing are visible.
  const byId = new Map<string, Array<{ slot: ArmoryJsonSlot; mod: ArmoryJsonItem }>>()
  for (const slot of slots) {
    for (const mod of slot?.mods ?? []) {
      if (typeof mod?.id !== 'number' || !mod?.name) continue
      const list = byId.get(String(mod.id)) ?? []
      list.push({ slot, mod })
      byId.set(String(mod.id), list)
    }
  }

  for (const [id, entries] of byId) {
    const schemaItem = schema.items.get(id)
    if (!schemaItem) {
      for (const { slot, mod } of entries) {
        findings.push({
          level: 'error',
          where: `${ownerKey}.${slot.slot} #${id} "${mod.name}"`,
          message: 'item no longer exists in items_game.txt',
          repair: () => {
            slot.mods = slot.mods.filter((m) => m !== mod)
          }
        })
      }
      continue
    }

    const declared = armorySlotFor(schemaItem)
    const declaredSlot = declared ? slotById.get(declared) : undefined
    const distinctSlots = new Set(entries.map((e) => e.slot.slot))

    if (distinctSlots.size > 1) {
      const keep = declaredSlot ?? entries[0].slot
      findings.push({
        level: 'error',
        where: `${ownerKey} #${id} "${schemaItem.name}"`,
        message: `listed in ${[...distinctSlots].join(', ')}; keeping "${keep.slot}"`,
        repair: () => {
          for (const { slot, mod } of entries) {
            if (slot === keep) continue
            slot.mods = slot.mods.filter((m) => m !== mod)
          }
        }
      })
      continue
    }

    const current = entries[0]
    if (declared && declaredSlot && current.slot.slot !== declared) {
      findings.push({
        level: 'error',
        where: `${ownerKey}.${current.slot.slot} #${id} "${schemaItem.name}"`,
        message: `the schema declares slot "${declared}"`,
        repair: () => {
          for (const { slot, mod } of entries) {
            if (slot === declaredSlot) continue
            slot.mods = slot.mods.filter((m) => m !== mod)
            declaredSlot.mods.push(mod)
          }
        }
      })
    } else if (declared && !declaredSlot) {
      findings.push({
        level: 'info',
        where: `${ownerKey}.${current.slot.slot} #${id} "${schemaItem.name}"`,
        message: `declared as slot "${declared}", which this owner has no slot for — left alone`
      })
    }
  }

  // Sets live in the armory and reference pieces by {slot, id}: both halves have to
  // exist here or "Equip Entire Set" equips nothing for that piece.
  for (const set of entry.sets ?? []) {
    const where = `${ownerKey} set ${set.id}`
    for (const piece of set.items ?? []) {
      const slot = slotById.get(piece.slot)
      if (!slot) {
        findings.push({
          level: 'error',
          where,
          message: `piece #${piece.id} claims slot "${piece.slot}", which this owner does not have`
        })
        continue
      }
      if (!slot.mods.some((mod) => mod.id === piece.id)) {
        findings.push({
          level: 'error',
          where,
          message: `piece #${piece.id} is not in slot "${piece.slot}"`
        })
      }
    }
  }
}
