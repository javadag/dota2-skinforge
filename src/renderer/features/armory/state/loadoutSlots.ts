import { resolveArmoryEntry } from '../../../../shared/armory/armoryCatalog'
import { SPECIAL_SLOTS, type HeroStance } from '../../../../shared/constants/dotaConstants'

export type { HeroStance }

export function splitStanceSlots(slots: Record<string, string>): Record<HeroStance, Record<string, string>> {
  const result: Record<HeroStance, Record<string, string>> = { default: {}, persona: {} }
  for (const [slot, item] of Object.entries(slots)) {
    result[isPersonaSlotId(slot) ? 'persona' : 'default'][slot] = item
  }
  return result
}

/** Return only the slots belonging to `stance` (`persona` vs `default`). */
export function filterSlotsForStance(slots: Record<string, string>, stance: HeroStance): Record<string, string> {
  const filtered: Record<string, string> = {}
  for (const [slot, item] of Object.entries(slots)) {
    if (!item) continue
    if (stance === 'persona' ? isPersonaSlotId(slot) : !isPersonaSlotId(slot)) {
      filtered[slot] = item
    }
  }
  return filtered
}

export function getDefaultPersonaModName(heroTag: string): string | undefined {
  const armory = resolveArmoryEntry(heroTag)
  return armory?.slots.find((s) => s.slot === SPECIAL_SLOTS.PERSONA)?.mods?.[0]?.name
}

/** True for persona selector or persona variant slot IDs (`persona`, `persona_selector`, `persona_*`, `*_persona_*`). */
export function isPersonaSlotId(slotId: string): boolean {
  return (
    slotId === SPECIAL_SLOTS.PERSONA ||
    slotId === SPECIAL_SLOTS.PERSONA_SELECTOR ||
    slotId.startsWith('persona_') ||
    slotId.includes('_persona_')
  )
}

/** Total number of equipped cosmetic slots across all heroes and categories. */
export function countEquippedSlots(heroSlots?: Record<string, Record<string, string>> | null): number {
  return Object.values(heroSlots || {}).reduce((acc, slots) => acc + Object.keys(slots || {}).length, 0)
}
