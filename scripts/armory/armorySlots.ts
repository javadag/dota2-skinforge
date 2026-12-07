import type { SchemaItem } from '../../src/main/services/modifier/schema'

/** Schema slot -> armory slot: `head_persona_1` -> `persona_head`, taunts have no armory slot. */
export function armorySlotFor(item: SchemaItem): string | undefined {
  if (item.prefab === 'taunt') return undefined
  const slot = item.resolvedSlot || item.slot
  if (!slot) return undefined
  if (slot === 'persona_selector') return 'persona'
  const persona = /^(.*)_persona_\d+$/.exec(slot)
  if (persona) return `persona_${persona[1]}`
  return slot
}

/** Reverse of `armorySlotFor`: armory slot -> schema slot holding its default item. */
export function schemaSlotForArmorySlot(slot: string): string {
  if (slot === 'persona') return 'persona_selector'
  const persona = /^persona_(.+)$/.exec(slot)
  if (persona) return `${persona[1]}_persona_1`
  return slot
}
