import type { HeroAbilityIconOverrides } from '../../../shared/armory/abilityIcons'
import type { HeroCustomizationsMap } from '../../../shared/armory/customization'
import { filterSlotsForStance, isPersonaSlotId, type HeroStance } from '../../features/armory/state/loadoutSlots'

function sortedEntries<T>(record: Record<string, T> | undefined): [string, T][] {
  if (!record) return []
  return Object.entries(record).sort(([a], [b]) => a.localeCompare(b))
}

export function collectActiveEquipped(
  heroSlots: Record<string, Record<string, string>>,
  heroActiveStance: Record<string, HeroStance>
): Record<string, Record<string, string>> {
  const equipped: Record<string, Record<string, string>> = {}
  for (const [heroTag, slots] of Object.entries(heroSlots || {})) {
    if (!slots) continue
    const clean = filterSlotsForStance(slots, heroActiveStance[heroTag] || 'default')
    if (Object.keys(clean).length > 0) equipped[heroTag] = clean
  }
  return equipped
}

/**
 * Deterministic fingerprint of the active loadout that `applyMods` would compile.
 * Used to highlight when the user's selections differ from the last applied VPK.
 */
export function computeLoadoutSignature(
  heroSlots: Record<string, Record<string, string>>,
  heroActiveStance: Record<string, HeroStance>,
  heroCustomizations: HeroCustomizationsMap,
  heroAbilityIcons: HeroAbilityIconOverrides
): string {
  const slots: Record<string, Record<string, string>> = {}
  for (const [hero, rawSlots] of sortedEntries(heroSlots)) {
    const active = filterSlotsForStance(rawSlots, heroActiveStance[hero] || 'default')
    const entries = sortedEntries(active).filter(([, item]) => Boolean(item))
    if (entries.length > 0) slots[hero] = Object.fromEntries(entries)
  }

  const customizations: Record<string, Record<string, { style?: number; prismaticColor?: string }>> = {}
  for (const [hero, rawCust] of sortedEntries(heroCustomizations)) {
    const stance = heroActiveStance[hero] || 'default'
    const entries = sortedEntries(rawCust).filter(
      ([slot, cust]) =>
        (stance === 'persona' ? isPersonaSlotId(slot) : !isPersonaSlotId(slot)) &&
        (cust.style !== undefined || cust.prismaticColor !== undefined)
    )
    if (entries.length > 0) {
      customizations[hero] = Object.fromEntries(
        entries.map(([slot, cust]) => [slot, { style: cust.style, prismaticColor: cust.prismaticColor }])
      )
    }
  }

  const icons: Record<string, Record<string, string>> = {}
  for (const [hero, rawIcons] of sortedEntries(heroAbilityIcons)) {
    const entries = sortedEntries(rawIcons).filter(([, icon]) => Boolean(icon))
    if (entries.length > 0) icons[hero] = Object.fromEntries(entries)
  }

  return JSON.stringify({ slots, customizations, icons })
}
