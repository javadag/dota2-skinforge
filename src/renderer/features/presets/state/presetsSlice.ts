import type { StateCreator } from 'zustand'
import type { HeroAbilityIconOverrides } from '../../../../shared/armory/abilityIcons'
import { formatCatalogName } from '../../../../shared/armory/armoryCatalog'
import { dropStaleStyles, type HeroCustomizationsMap, type ItemCustomization } from '../../../../shared/armory/customization'
import { removeStorageKeys, STORAGE_KEYS, writeJsonStorage } from '../../../state/storage'
import type { AppStoreState } from '../../../state/useAppStore'
import { filterSlotsForStance, splitStanceSlots } from '../../armory/state/loadoutSlots'
import type { HeroStance } from '../../armory/state/loadoutSlots'

import { filterCustomizationsForStance, getStoredHeroPresets, getStoredPresets, type HeroPreset, type Preset } from './readSavedPresets'

export type { HeroPreset, Preset } from './readSavedPresets'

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
    const current = get()
    const heroCustomizations: HeroCustomizationsMap = {}
    for (const [heroTag, cust] of Object.entries(current.heroCustomizations || {})) {
      const stance: HeroStance = current.heroActiveStance[heroTag] || 'default'
      const activeCust = filterCustomizationsForStance(cust, stance)
      if (Object.keys(activeCust).length > 0) heroCustomizations[heroTag] = activeCust
    }
    const abilityIcons: HeroAbilityIconOverrides = {}
    for (const [heroTag, icons] of Object.entries(current.heroAbilityIcons || {})) {
      if (icons && Object.keys(icons).length > 0) abilityIcons[heroTag] = { ...icons }
    }
    const newPreset: Preset = {
      id: 'preset_' + Date.now(),
      name,
      timestamp: Date.now(),
      heroSlots: JSON.parse(JSON.stringify(current.heroSlots)) as Record<string, Record<string, string>>,
      heroCustomizations,
      abilityIcons: Object.keys(abilityIcons).length > 0 ? abilityIcons : undefined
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
      const heroAbilityIcons: HeroAbilityIconOverrides = {}
      for (const [heroTag, icons] of Object.entries(preset.abilityIcons ?? {})) {
        if (icons && Object.keys(icons).length > 0) heroAbilityIcons[heroTag] = { ...icons }
      }
      const heroSlots: AppStoreState['heroSlots'] = {}
      const heroStanceSlots = { ...state.heroStanceSlots }
      const heroActiveStance = { ...state.heroActiveStance }
      const hasSavedCustomizations = preset.heroCustomizations !== undefined
      let heroCustomizations: HeroCustomizationsMap = hasSavedCustomizations ? { ...state.heroCustomizations } : state.heroCustomizations

      const allHeroes = new Set([
        ...Object.keys(state.heroSlots),
        ...Object.keys(savedSlots),
        ...(hasSavedCustomizations ? Object.keys(state.heroCustomizations) : []),
        ...(hasSavedCustomizations ? Object.keys(preset.heroCustomizations || {}) : [])
      ])

      for (const hero of allHeroes) {
        const currentStance = state.heroActiveStance[hero] || 'default'
        const stances = { ...heroStanceSlots[hero], [currentStance]: state.heroSlots[hero] || {} }
        const saved = splitStanceSlots(savedSlots[hero] || {})
        const hasDefault = Object.keys(saved.default).length > 0
        const hasPersona = Object.keys(saved.persona).length > 0
        const active = hasDefault === hasPersona ? currentStance : hasPersona ? 'persona' : 'default'

        // Presets contain active items. Keep the other stance's loadout unless the preset supplies it.
        const updatedStances: HeroStance[] = []
        for (const stance of ['default', 'persona'] as const) {
          if (stance !== active && !Object.keys(saved[stance]).length) continue
          updatedStances.push(stance)
          if (!hasSavedCustomizations) {
            heroCustomizations = dropStaleStyles(heroCustomizations, hero, stances[stance] || {}, saved[stance])
          }
          stances[stance] = saved[stance]
        }

        if (hasSavedCustomizations) {
          const nextHeroCust: Record<string, ItemCustomization> = {}
          for (const stance of ['default', 'persona'] as const) {
            const source = updatedStances.includes(stance) ? preset.heroCustomizations?.[hero] : state.heroCustomizations[hero]
            Object.assign(nextHeroCust, filterCustomizationsForStance(source, stance))
          }
          if (Object.keys(nextHeroCust).length > 0) heroCustomizations[hero] = nextHeroCust
          else delete heroCustomizations[hero]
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
