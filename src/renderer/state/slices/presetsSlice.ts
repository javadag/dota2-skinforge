import type { StateCreator } from 'zustand'
import { formatCatalogName } from '../../../shared/armory/armoryCatalog'
import { isPersonaSlotId } from '../../../shared/armory/armoryTypes'
import type { HeroAbilityIconOverrides } from '../../../shared/types/abilityIcons'
import { dropStaleStyles, type ItemCustomization } from '../../../shared/types/customization'
import { isPlainObject, lowercaseSlotKeys, readJsonStorage, removeStorageKeys, STORAGE_KEYS, writeJsonStorage } from '../storage'
import type { AppStoreState } from '../useAppStore'
import { filterSlotsForStance, splitStanceSlots, type HeroStance } from './loadoutSlice'

export interface Preset {
  id: string
  name: string
  timestamp: number
  heroSlots: Record<string, Record<string, string>>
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

function filterCustomizationsForStance(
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

function getStoredPresets(): Preset[] {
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
    presets.push({
      id: item.id,
      name: item.name,
      timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
      heroSlots: cleanSlots,
      abilityIcons: isPlainObject(item.abilityIcons) ? (item.abilityIcons as HeroAbilityIconOverrides) : undefined
    })
  }
  return presets
}

function getStoredHeroPresets(): Record<string, HeroPreset[]> {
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

export interface PresetsSlice {
  presets: Preset[]
  heroPresets: Record<string, HeroPreset[]>
  addPreset: (name: string) => void
  applyPreset: (preset: Preset) => void
  deletePreset: (presetId: string) => void
  addHeroPreset: (heroTag: string, name: string) => void
  applyHeroPreset: (heroTag: string, preset: HeroPreset) => void
  deleteHeroPreset: (heroTag: string, presetId: string) => void
  clearAllPresets: () => void
}

export const createPresetsSlice: StateCreator<AppStoreState, [], [], PresetsSlice> = (set, get) => ({
  presets: getStoredPresets(),
  heroPresets: getStoredHeroPresets(),

  addPreset: (name) => {
    const newPreset: Preset = {
      id: 'preset_' + Date.now(),
      name,
      timestamp: Date.now(),
      heroSlots: JSON.parse(JSON.stringify(get().heroSlots)) as Record<string, Record<string, string>>,
      abilityIcons: get().heroAbilityIcons
    }
    set((state) => {
      const updated = [newPreset, ...state.presets]
      writeJsonStorage(STORAGE_KEYS.presets, updated)
      return { presets: updated, isPresetModalOpen: false, presetModalHeroTag: null }
    })
    get().addLog(`Created preset "${name}".`, 'success')
  },

  applyPreset: (preset) => {
    set((state) => {
      const savedSlots = preset.heroSlots || {}
      const heroAbilityIcons = preset.abilityIcons ?? {}
      const heroSlots: AppStoreState['heroSlots'] = {}
      const heroStanceSlots = { ...state.heroStanceSlots }
      const heroActiveStance = { ...state.heroActiveStance }
      let heroCustomizations = state.heroCustomizations

      for (const hero of new Set([...Object.keys(state.heroSlots), ...Object.keys(savedSlots)])) {
        const currentStance = state.heroActiveStance[hero] || 'default'
        const stances = { ...heroStanceSlots[hero], [currentStance]: state.heroSlots[hero] || {} }
        const saved = splitStanceSlots(savedSlots[hero] || {})
        const hasDefault = Object.keys(saved.default).length > 0
        const hasPersona = Object.keys(saved.persona).length > 0
        const active = hasDefault === hasPersona ? currentStance : hasPersona ? 'persona' : 'default'

        // Presets contain active items. Keep the other stance's loadout unless the preset supplies it.
        for (const stance of ['default', 'persona'] as const) {
          if (stance !== active && !Object.keys(saved[stance]).length) continue
          heroCustomizations = dropStaleStyles(heroCustomizations, hero, stances[stance] || {}, saved[stance])
          stances[stance] = saved[stance]
        }
        heroStanceSlots[hero] = stances
        heroActiveStance[hero] = active
        if (hasDefault || hasPersona) heroSlots[hero] = saved[active]
      }

      writeJsonStorage(STORAGE_KEYS.heroSlots, heroSlots)
      writeJsonStorage(STORAGE_KEYS.heroStanceSlots, heroStanceSlots)
      writeJsonStorage(STORAGE_KEYS.heroActiveStance, heroActiveStance)
      writeJsonStorage(STORAGE_KEYS.abilityIcons, heroAbilityIcons)
      if (heroCustomizations !== state.heroCustomizations) {
        writeJsonStorage(STORAGE_KEYS.heroCustomizations, heroCustomizations)
      }
      return { heroSlots, heroStanceSlots, heroActiveStance, heroCustomizations, heroAbilityIcons }
    })
    get().addLog(`Applied cosmetic preset "${preset.name}".`, 'success')
  },

  deletePreset: (presetId) => {
    set((state) => {
      const updated = state.presets.filter((p) => p.id !== presetId)
      writeJsonStorage(STORAGE_KEYS.presets, updated)
      return { presets: updated }
    })
    get().addLog('Preset deleted.', 'info')
  },

  addHeroPreset: (heroTag, name) => {
    const state = get()
    const stance: HeroStance = state.heroActiveStance[heroTag] || 'default'
    const slots = filterSlotsForStance(state.heroSlots[heroTag] || {}, stance)
    const customizations = filterCustomizationsForStance(state.heroCustomizations[heroTag], stance)
    const abilityIcons = state.heroAbilityIcons[heroTag] ? { ...state.heroAbilityIcons[heroTag] } : {}

    const newPreset: HeroPreset = {
      id: `hero_preset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      timestamp: Date.now(),
      stance,
      slots,
      customizations: Object.keys(customizations).length > 0 ? customizations : undefined,
      abilityIcons: Object.keys(abilityIcons).length > 0 ? abilityIcons : undefined
    }

    set((prev) => {
      const existing = prev.heroPresets[heroTag] || []
      const updated = { ...prev.heroPresets, [heroTag]: [newPreset, ...existing] }
      writeJsonStorage(STORAGE_KEYS.heroPresets, updated)
      return { heroPresets: updated, isPresetModalOpen: false, presetModalHeroTag: null }
    })
    get().addLog(`Created hero preset "${name}" for ${formatCatalogName(heroTag)}.`, 'success')
  },

  applyHeroPreset: (heroTag, preset) => {
    set((state) => {
      const currentStance: HeroStance = state.heroActiveStance[heroTag] || 'default'
      const targetStance: HeroStance = preset.stance === 'persona' ? 'persona' : 'default'
      const otherStance: HeroStance = targetStance === 'persona' ? 'default' : 'persona'
      const targetSlots = filterSlotsForStance(preset.slots || {}, targetStance)

      // Preserve the inactive stance's loadout and styles while replacing only the target stance.
      const existingStances = {
        ...state.heroStanceSlots[heroTag],
        [currentStance]: filterSlotsForStance(state.heroSlots[heroTag] || {}, currentStance)
      }
      const heroStanceSlots = {
        ...state.heroStanceSlots,
        [heroTag]: { ...existingStances, [targetStance]: targetSlots }
      }
      const heroActiveStance: Record<string, HeroStance> = { ...state.heroActiveStance, [heroTag]: targetStance }
      const heroSlots = { ...state.heroSlots }
      if (Object.keys(targetSlots).length > 0) heroSlots[heroTag] = targetSlots
      else delete heroSlots[heroTag]

      const preservedOtherCust = filterCustomizationsForStance(state.heroCustomizations[heroTag], otherStance)
      const presetCust = filterCustomizationsForStance(preset.customizations, targetStance)
      const mergedCust = { ...preservedOtherCust, ...presetCust }
      const heroCustomizations = { ...state.heroCustomizations }
      if (Object.keys(mergedCust).length > 0) heroCustomizations[heroTag] = mergedCust
      else delete heroCustomizations[heroTag]

      const heroAbilityIcons = { ...state.heroAbilityIcons }
      if (preset.abilityIcons && Object.keys(preset.abilityIcons).length > 0) {
        heroAbilityIcons[heroTag] = { ...preset.abilityIcons }
      } else {
        delete heroAbilityIcons[heroTag]
      }

      writeJsonStorage(STORAGE_KEYS.heroSlots, heroSlots)
      writeJsonStorage(STORAGE_KEYS.heroStanceSlots, heroStanceSlots)
      writeJsonStorage(STORAGE_KEYS.heroActiveStance, heroActiveStance)
      writeJsonStorage(STORAGE_KEYS.heroCustomizations, heroCustomizations)
      writeJsonStorage(STORAGE_KEYS.abilityIcons, heroAbilityIcons)

      return { heroSlots, heroStanceSlots, heroActiveStance, heroCustomizations, heroAbilityIcons }
    })
    get().addLog(`Applied hero preset "${preset.name}" for ${formatCatalogName(heroTag)}.`, 'success')
  },

  deleteHeroPreset: (heroTag, presetId) => {
    set((state) => {
      const remaining = (state.heroPresets[heroTag] || []).filter((p) => p.id !== presetId)
      const updated = { ...state.heroPresets }
      if (remaining.length > 0) updated[heroTag] = remaining
      else delete updated[heroTag]
      writeJsonStorage(STORAGE_KEYS.heroPresets, updated)
      return { heroPresets: updated }
    })
    get().addLog('Hero preset deleted.', 'info')
  },

  clearAllPresets: () => {
    set({ presets: [], heroPresets: {} })
    removeStorageKeys(STORAGE_KEYS.presets, STORAGE_KEYS.heroPresets)
    get().addLog('All presets cleared.', 'warn')
  }
})
