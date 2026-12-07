import type { StateCreator } from 'zustand'
import { formatCatalogName, resolveArmoryEntry } from '../../../../shared/armory/armoryCatalog'
import type { ArmoryEntry, CatalogEntry } from '../../../../shared/armory/armory.types'
import { isPersonaSlotId } from './loadoutSlots'
import type { HeroSet } from '../../../../shared/armory/heroSets'
import { type HeroAbilityIconOverrides } from '../../../../shared/armory/abilityIcons'
import type { HeroCustomizationsMap, ItemCustomization } from '../../../../shared/armory/customization'
import { dropStaleStyles } from '../../../../shared/armory/customization'
import { readJsonStorage, STORAGE_KEYS, writeJsonStorage } from '../../../state/storage'
import type { AppStoreState } from '../../../state/useAppStore'

import { createLoadoutResetActions } from './loadoutResetActions'
import { filterSlotsForStance, getDefaultPersonaModName } from './loadoutSlots'
import type { HeroStance } from './loadoutSlots'
import { readSavedLoadout } from './readSavedLoadout'

export interface LoadoutSlice {
  heroes: CatalogEntry[]
  categories: CatalogEntry[]
  selectedHero: CatalogEntry | null
  heroSlots: Record<string, Record<string, string>>
  heroStanceSlots: Record<string, { default?: Record<string, string>; persona?: Record<string, string> }>
  heroActiveStance: Record<string, HeroStance>
  heroCustomizations: HeroCustomizationsMap
  heroAbilityIcons: HeroAbilityIconOverrides
  activeArmory: ArmoryEntry | null

  setSelectedHero: (hero: CatalogEntry | null) => void
  setHeroSlot: (heroTag: string, slotId: string, itemName: string) => void
  setSlotCustomization: (heroTag: string, slotId: string, customization: Partial<ItemCustomization>) => void
  setAbilityIcon: (heroTag: string, ability: string, icon?: string) => void
  resetHeroAbilityIcons: (heroTag: string) => void
  resetHeroSlot: (heroTag: string, slotId: string) => void
  resetAllHeroSlots: (heroTag: string) => void
  clearAllEquippedSlots: () => Promise<void>
  setHeroActiveStance: (heroTag: string, stance: HeroStance) => void
  equipSet: (heroTag: string, set: HeroSet) => void
}

export const createLoadoutSlice: StateCreator<AppStoreState, [], [], LoadoutSlice> = (set, get, store) => {
  const initial = readSavedLoadout()

  return {
    heroes: [],
    categories: [],
    selectedHero: null,
    heroSlots: initial.heroSlots,
    heroStanceSlots: initial.heroStanceSlots,
    heroActiveStance: initial.heroActiveStance,
    heroCustomizations: initial.heroCustomizations,
    heroAbilityIcons: readJsonStorage<HeroAbilityIconOverrides>(STORAGE_KEYS.abilityIcons, {}),
    activeArmory: null,

    setSelectedHero: (hero) => {
      // Reset picker filters on every navigation so a modal filter never empties a single-slot category view.
      if (!hero) {
        set({ selectedHero: null, activeArmory: null, modalRarityFilter: 'all', modalSearchQuery: '' })
        return
      }
      set({
        selectedHero: hero,
        activeArmory: resolveArmoryEntry(hero.tag, hero),
        modalRarityFilter: 'all',
        modalSearchQuery: ''
      })
    },

    setHeroSlot: (heroTag, slotId, itemName) => {
      set((state) => {
        const currentStance = state.heroActiveStance[heroTag] || 'default'
        const currentSlots = state.heroSlots[heroTag] || {}
        const updatedHero = { ...filterSlotsForStance(currentSlots, currentStance), [slotId]: itemName }
        const updatedHeroSlots = { ...state.heroSlots, [heroTag]: updatedHero }
        const updatedStanceSlots = {
          ...state.heroStanceSlots,
          [heroTag]: { ...(state.heroStanceSlots[heroTag] || {}), [currentStance]: updatedHero }
        }
        const updatedCust = dropStaleStyles(state.heroCustomizations, heroTag, currentSlots, updatedHero)

        writeJsonStorage(STORAGE_KEYS.heroSlots, updatedHeroSlots)
        writeJsonStorage(STORAGE_KEYS.heroStanceSlots, updatedStanceSlots)
        if (updatedCust !== state.heroCustomizations) writeJsonStorage(STORAGE_KEYS.heroCustomizations, updatedCust)

        return { heroSlots: updatedHeroSlots, heroStanceSlots: updatedStanceSlots, heroCustomizations: updatedCust }
      })
    },

    setSlotCustomization: (heroTag, slotId, update) => {
      set((state) => {
        const heroCurrent = state.heroCustomizations[heroTag] || {}
        const updated = {
          ...state.heroCustomizations,
          [heroTag]: { ...heroCurrent, [slotId]: { ...(heroCurrent[slotId] || {}), ...update } }
        }
        writeJsonStorage(STORAGE_KEYS.heroCustomizations, updated)
        return { heroCustomizations: updated }
      })
    },

    setAbilityIcon: (heroTag, ability, icon) => {
      set((state) => {
        const heroAbilityIcons = { ...state.heroAbilityIcons }
        const choices = { ...heroAbilityIcons[heroTag] }
        if (icon) choices[ability] = icon
        else delete choices[ability]
        if (Object.keys(choices).length) heroAbilityIcons[heroTag] = choices
        else delete heroAbilityIcons[heroTag]
        writeJsonStorage(STORAGE_KEYS.abilityIcons, heroAbilityIcons)
        return { heroAbilityIcons }
      })
    },

    resetHeroAbilityIcons: (heroTag) => {
      set((state) => {
        if (!state.heroAbilityIcons[heroTag]) return state
        const heroAbilityIcons = { ...state.heroAbilityIcons }
        delete heroAbilityIcons[heroTag]
        writeJsonStorage(STORAGE_KEYS.abilityIcons, heroAbilityIcons)
        return { heroAbilityIcons }
      })
    },

    ...createLoadoutResetActions(set, get, store),

    setHeroActiveStance: (heroTag, stance) => {
      const state = get()
      const currentStance = state.heroActiveStance[heroTag] || 'default'
      if (currentStance === stance) return

      const sanitizedCurrent = filterSlotsForStance(state.heroSlots[heroTag] || {}, currentStance)
      const updatedStanceSlots = {
        ...state.heroStanceSlots,
        [heroTag]: { ...(state.heroStanceSlots[heroTag] || {}), [currentStance]: sanitizedCurrent }
      }

      const targetSlots = filterSlotsForStance(updatedStanceSlots[heroTag]?.[stance] || {}, stance)
      if (stance === 'persona' && !targetSlots['persona']) {
        const personaMod = getDefaultPersonaModName(heroTag)
        if (personaMod) targetSlots['persona'] = personaMod
      }

      const updatedActiveStance: Record<string, HeroStance> = { ...state.heroActiveStance, [heroTag]: stance }
      updatedStanceSlots[heroTag] = { ...(updatedStanceSlots[heroTag] || {}), [stance]: targetSlots }
      const updatedHeroSlots = { ...state.heroSlots }
      if (Object.keys(targetSlots).length > 0) updatedHeroSlots[heroTag] = targetSlots
      else delete updatedHeroSlots[heroTag]

      writeJsonStorage(STORAGE_KEYS.heroActiveStance, updatedActiveStance)
      writeJsonStorage(STORAGE_KEYS.heroStanceSlots, updatedStanceSlots)
      writeJsonStorage(STORAGE_KEYS.heroSlots, updatedHeroSlots)

      set({ heroActiveStance: updatedActiveStance, heroStanceSlots: updatedStanceSlots, heroSlots: updatedHeroSlots })
      get().addLog(`Switched ${formatCatalogName(heroTag)} to ${stance === 'persona' ? 'Persona' : 'Default'} stance.`, 'info')
    },

    equipSet: (heroTag, setObj) => {
      const state = get()
      const targetStance: HeroStance = setObj.isPersona ? 'persona' : 'default'
      const targetSlots = Object.fromEntries(setObj.items.map(({ slot, name }) => [slot, name]))

      if (setObj.isPersona && !targetSlots['persona']) {
        const personaMod = getDefaultPersonaModName(heroTag)
        if (personaMod) targetSlots['persona'] = personaMod
      }

      const currentStyles = state.heroCustomizations[heroTag]
      let updatedCust = state.heroCustomizations
      if (currentStyles) {
        const inactiveStyles = Object.entries(currentStyles).filter(([slot]) => isPersonaSlotId(slot) !== Boolean(setObj.isPersona))
        if (inactiveStyles.length !== Object.keys(currentStyles).length) {
          updatedCust = { ...state.heroCustomizations, [heroTag]: Object.fromEntries(inactiveStyles) }
          writeJsonStorage(STORAGE_KEYS.heroCustomizations, updatedCust)
        }
      }

      const updatedStanceSlots = {
        ...state.heroStanceSlots,
        [heroTag]: { ...(state.heroStanceSlots[heroTag] || {}), [targetStance]: targetSlots }
      }
      const updatedActiveStance: Record<string, HeroStance> = { ...state.heroActiveStance, [heroTag]: targetStance }
      const updatedHeroSlots = { ...state.heroSlots, [heroTag]: targetSlots }

      writeJsonStorage(STORAGE_KEYS.heroActiveStance, updatedActiveStance)
      writeJsonStorage(STORAGE_KEYS.heroStanceSlots, updatedStanceSlots)
      writeJsonStorage(STORAGE_KEYS.heroSlots, updatedHeroSlots)

      set({
        heroActiveStance: updatedActiveStance,
        heroStanceSlots: updatedStanceSlots,
        heroSlots: updatedHeroSlots,
        heroCustomizations: updatedCust
      })
      get().addLog(`Equipped entire set "${setObj.name}" for ${formatCatalogName(heroTag)} (${setObj.items.length} pieces).`, 'success')
    }
  }
}
