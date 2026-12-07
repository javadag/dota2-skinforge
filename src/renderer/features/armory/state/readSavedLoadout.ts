import type { HeroCustomizationsMap } from '../../../../shared/armory/customization'
import type { ItemCustomization } from '../../../../shared/armory/customization'
import { isPlainObject, lowercaseSlotKeys, readJsonStorage, STORAGE_KEYS } from '../../../state/storage'
import { filterSlotsForStance, splitStanceSlots } from './loadoutSlots'
import type { HeroStance } from './loadoutSlots'

function loadStoredStanceSlots(
  initialSlots: Record<string, Record<string, string>>
): Record<string, { default?: Record<string, string>; persona?: Record<string, string> }> {
  const parsed = readJsonStorage<unknown>(STORAGE_KEYS.heroStanceSlots, null)
  if (isPlainObject(parsed)) {
    const clean: Record<string, { default?: Record<string, string>; persona?: Record<string, string> }> = {}
    for (const [heroTag, stances] of Object.entries(parsed)) {
      if (!isPlainObject(stances)) continue
      const entry: { default?: Record<string, string>; persona?: Record<string, string> } = {}
      if (isPlainObject(stances.default)) {
        entry.default = filterSlotsForStance(stances.default as Record<string, string>, 'default')
      }
      if (isPlainObject(stances.persona)) {
        entry.persona = filterSlotsForStance(stances.persona as Record<string, string>, 'persona')
      }
      clean[heroTag] = entry
    }
    return clean
  }

  // Migrate legacy single-dictionary heroSlots into partitioned stance slots.
  const migrated: Record<string, { default?: Record<string, string>; persona?: Record<string, string> }> = {}
  for (const [heroTag, slots] of Object.entries(initialSlots)) {
    if (!isPlainObject(slots)) continue
    migrated[heroTag] = splitStanceSlots(slots)
  }
  return migrated
}

export function readSavedLoadout() {
  const rawSlots = readJsonStorage<Record<string, unknown>>(STORAGE_KEYS.heroSlots, {})
  const initialSlots: Record<string, Record<string, string>> = {}
  for (const [heroTag, slots] of Object.entries(rawSlots)) {
    if (isPlainObject(slots)) initialSlots[heroTag] = lowercaseSlotKeys(slots as Record<string, string>)
  }

  const initialStanceSlots = loadStoredStanceSlots(initialSlots)
  const rawActiveStance = readJsonStorage<Record<string, unknown>>(STORAGE_KEYS.heroActiveStance, {})
  const initialActiveStance: Record<string, HeroStance> = {}
  for (const [heroTag, stance] of Object.entries(rawActiveStance)) {
    if (stance === 'default' || stance === 'persona') initialActiveStance[heroTag] = stance
  }

  const rawCustomizations = readJsonStorage<Record<string, unknown>>(STORAGE_KEYS.heroCustomizations, {})
  const initialCustomizations: HeroCustomizationsMap = {}
  for (const [heroTag, cust] of Object.entries(rawCustomizations)) {
    if (isPlainObject(cust)) initialCustomizations[heroTag] = lowercaseSlotKeys(cust as Record<string, ItemCustomization>)
  }

  // Normalize legacy mixed-case slot keys (e.g. Valve's "Legs" on Drow Ranger).
  for (const stances of Object.values(initialStanceSlots)) {
    if (stances.default) stances.default = lowercaseSlotKeys(stances.default)
    if (stances.persona) stances.persona = lowercaseSlotKeys(stances.persona)
  }

  // Align active heroSlots with each hero's active stance so cross-stance leftovers never leak in.
  for (const heroTag of Object.keys(initialSlots)) {
    const stance = initialActiveStance[heroTag] || 'default'
    const filtered = filterSlotsForStance(initialStanceSlots[heroTag]?.[stance] || {}, stance)
    if (Object.keys(filtered).length > 0) initialSlots[heroTag] = filtered
    else delete initialSlots[heroTag]
  }

  return {
    heroSlots: initialSlots,
    heroStanceSlots: initialStanceSlots,
    heroActiveStance: initialActiveStance,
    heroCustomizations: initialCustomizations
  }
}
