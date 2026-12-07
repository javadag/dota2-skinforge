import { isPersonaSlotId } from '../../armory/state/loadoutSlots'
import type { HeroAbilityIconOverrides } from '../../../../shared/armory/abilityIcons'
import type { HeroCustomizationsMap, ItemCustomization } from '../../../../shared/armory/customization'
import { isPlainObject, lowercaseSlotKeys, readJsonStorage, STORAGE_KEYS } from '../../../state/storage'
import { filterSlotsForStance } from '../../armory/state/loadoutSlots'
import type { HeroStance } from '../../armory/state/loadoutSlots'

export interface Preset {
  id: string
  name: string
  timestamp: number
  heroSlots: Record<string, Record<string, string>>
  heroCustomizations?: HeroCustomizationsMap
  abilityIcons?: HeroAbilityIconOverrides
}

export interface HeroPreset {
  id: string
  name: string
  timestamp: number
  stance: HeroStance
  slots: Record<string, string>
  customizations?: Record<string, ItemCustomization>
  abilityIcons?: Record<string, string>
}

export function filterCustomizationsForStance(
  customizations: Record<string, ItemCustomization> | undefined,
  stance: HeroStance
): Record<string, ItemCustomization> {
  if (!customizations) return {}
  const filtered: Record<string, ItemCustomization> = {}
  for (const [slot, value] of Object.entries(customizations)) {
    if (stance === 'persona' ? isPersonaSlotId(slot) : !isPersonaSlotId(slot)) {
      filtered[slot] = { ...value }
    }
  }
  return filtered
}

export function getStoredPresets(): Preset[] {
  const raw = readJsonStorage<unknown[]>(STORAGE_KEYS.presets, [])
  const presets: Preset[] = []
  // Legacy presets can hold mixed-case slot IDs such as Valve's "Legs"; slots are lowercase now.
  for (const item of raw) {
    if (!isPlainObject(item) || typeof item.id !== 'string' || typeof item.name !== 'string') continue
    const cleanSlots: Record<string, Record<string, string>> = {}
    if (isPlainObject(item.heroSlots)) {
      for (const [heroTag, slots] of Object.entries(item.heroSlots)) {
        if (!isPlainObject(slots)) continue
        const lowered = lowercaseSlotKeys(slots as Record<string, string>)
        if (Object.keys(lowered).length > 0) cleanSlots[heroTag] = lowered
      }
    }
    let cleanCust: HeroCustomizationsMap | undefined
    if (isPlainObject(item.heroCustomizations)) {
      cleanCust = {}
      for (const [heroTag, cust] of Object.entries(item.heroCustomizations)) {
        if (!isPlainObject(cust)) continue
        const lowered = lowercaseSlotKeys(cust as Record<string, ItemCustomization>)
        if (Object.keys(lowered).length > 0) cleanCust[heroTag] = lowered
      }
    }
    presets.push({
      id: item.id,
      name: item.name,
      timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
      heroSlots: cleanSlots,
      heroCustomizations: cleanCust,
      abilityIcons: isPlainObject(item.abilityIcons) ? (item.abilityIcons as HeroAbilityIconOverrides) : undefined
    })
  }
  return presets
}

function recordsEqual(a: Record<string, string> | undefined, b: Record<string, string> | undefined): boolean {
  const entriesA = Object.entries(a || {}).filter(([, value]) => Boolean(value))
  const entriesB = Object.entries(b || {}).filter(([, value]) => Boolean(value))
  if (entriesA.length !== entriesB.length) return false
  const mapB = Object.fromEntries(entriesB)
  return entriesA.every(([key, value]) => mapB[key] === value)
}

function hasCustomizationValue(cust: ItemCustomization | undefined): boolean {
  return cust !== undefined && (cust.style !== undefined || cust.prismaticColor !== undefined)
}

export function isHeroPresetActive(
  preset: HeroPreset,
  stance: HeroStance,
  slots: Record<string, string>,
  customizations: Record<string, ItemCustomization> | undefined,
  abilityIcons: Record<string, string> | undefined
): boolean {
  if (preset.stance !== stance) return false
  if (!recordsEqual(preset.slots, slots)) return false
  if (!recordsEqual(preset.abilityIcons, abilityIcons)) return false

  const activeCustEntries = Object.entries(customizations || {}).filter(
    ([slot, cust]) => (stance === 'persona' ? isPersonaSlotId(slot) : !isPersonaSlotId(slot)) && hasCustomizationValue(cust)
  )
  const presetCustEntries = Object.entries(preset.customizations || {}).filter(([, cust]) => hasCustomizationValue(cust))
  if (activeCustEntries.length !== presetCustEntries.length) return false
  const presetCust = preset.customizations || {}
  return activeCustEntries.every(
    ([slot, cust]) => presetCust[slot]?.style === cust.style && presetCust[slot]?.prismaticColor === cust.prismaticColor
  )
}

export function getStoredHeroPresets(): Record<string, HeroPreset[]> {
  const raw = readJsonStorage<Record<string, unknown>>(STORAGE_KEYS.heroPresets, {})
  const byHero: Record<string, HeroPreset[]> = {}
  for (const [heroTag, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue
    const presets: HeroPreset[] = []
    for (const item of list) {
      if (!isPlainObject(item) || typeof item.id !== 'string' || typeof item.name !== 'string') continue
      const stance: HeroStance = item.stance === 'persona' ? 'persona' : 'default'
      const slots = isPlainObject(item.slots) ? filterSlotsForStance(lowercaseSlotKeys(item.slots as Record<string, string>), stance) : {}
      const rawCust = isPlainObject(item.customizations)
        ? filterCustomizationsForStance(lowercaseSlotKeys(item.customizations as Record<string, ItemCustomization>), stance)
        : {}
      const rawIcons: Record<string, string> = {}
      if (isPlainObject(item.abilityIcons)) {
        for (const [ability, icon] of Object.entries(item.abilityIcons)) {
          if (typeof icon === 'string' && icon) rawIcons[ability] = icon
        }
      }
      presets.push({
        id: item.id,
        name: item.name,
        timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
        stance,
        slots,
        customizations: Object.keys(rawCust).length > 0 ? rawCust : undefined,
        abilityIcons: Object.keys(rawIcons).length > 0 ? rawIcons : undefined
      })
    }
    if (presets.length > 0) byHero[heroTag] = presets
  }
  return byHero
}
