import type { StateCreator } from 'zustand'
import type { ArmorySlot, CatalogEntry, HeroAttribute } from '../../../shared/armory/armory.types'
import { resolveArmoryEntry } from '../../../shared/armory/armoryCatalog'
import { ArmoryCategoryGroup } from '../../../shared/constants/dotaConstants'
import { readJsonStorage, STORAGE_KEYS, writeJsonStorage } from '../storage'
import type { AppStoreState } from '../useAppStore'

export type AppTab = 'heroes' | 'presets' | 'launch' | 'settings' | 'about'
export type AttributeFilter = 'all' | HeroAttribute

export interface DialogRequest {
  kind: 'alert' | 'confirm'
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

let pendingDialogResolve: ((confirmed: boolean) => void) | null = null

export interface NavigationSlice {
  // Navigation & Filtering State
  activeTab: AppTab
  activeCategoryGroup: ArmoryCategoryGroup
  attrFilter: AttributeFilter
  searchQuery: string
  equippedOnly: boolean
  favoritesOnly: boolean
  favoriteHeroes: string[]

  // Modals & Panels State
  activeModalSlot: ArmorySlot | null
  modalRarityFilter: string
  modalSearchQuery: string
  isPresetModalOpen: boolean
  presetModalHeroTag: string | null
  patchAlertVisible: boolean
  isConsoleOpen: boolean
  isUpdateModalOpen: boolean
  isBugReportOpen: boolean
  isGlobalSearchOpen: boolean
  dialog: DialogRequest | null

  // Navigation Actions
  setTab: (tab: AppTab, category?: ArmoryCategoryGroup | null) => void
  setAttrFilter: (attr: AttributeFilter) => void
  setSearchQuery: (query: string) => void
  toggleEquippedOnly: () => void
  toggleFavoritesOnly: () => void
  toggleFavoriteHero: (heroTag: string) => void

  // Modal Actions
  openSlotModal: (hero: CatalogEntry, slot: ArmorySlot) => void
  closeSlotModal: () => void
  setModalRarityFilter: (rarity: string) => void
  setModalSearchQuery: (query: string) => void
  openPresetModal: (heroTag?: string | null) => void
  closePresetModal: () => void
  toggleConsole: () => void
  setPatchAlertVisible: (visible: boolean) => void
  setUpdateModalOpen: (open: boolean) => void
  setBugReportOpen: (open: boolean) => void
  setGlobalSearchOpen: (open: boolean) => void
  openAlert: (title: string, message: string) => Promise<void>
  openConfirm: (options: Omit<DialogRequest, 'kind'>) => Promise<boolean>
  resolveDialog: (confirmed: boolean) => void
}

export const createNavigationSlice: StateCreator<AppStoreState, [], [], NavigationSlice> = (set) => ({
  activeTab: 'heroes',
  activeCategoryGroup: 'hero',
  attrFilter: 'all',
  searchQuery: '',
  equippedOnly: false,
  favoritesOnly: false,
  favoriteHeroes: readJsonStorage<string[]>(STORAGE_KEYS.favoriteHeroes, []).filter((v) => typeof v === 'string'),

  activeModalSlot: null,
  modalRarityFilter: 'all',
  modalSearchQuery: '',
  isPresetModalOpen: false,
  presetModalHeroTag: null,
  patchAlertVisible: false,
  isConsoleOpen: false,
  isUpdateModalOpen: false,
  isBugReportOpen: false,
  isGlobalSearchOpen: false,
  dialog: null,

  setTab: (tab, category = null) => {
    set((state) => ({
      activeTab: tab,
      activeCategoryGroup: category ?? (tab === 'heroes' ? state.activeCategoryGroup : 'hero')
    }))
  },

  setAttrFilter: (attr) => set({ attrFilter: attr }),

  setSearchQuery: (query) => set({ searchQuery: query }),

  toggleEquippedOnly: () => set((state) => ({ equippedOnly: !state.equippedOnly })),

  toggleFavoritesOnly: () => set((state) => ({ favoritesOnly: !state.favoritesOnly })),

  toggleFavoriteHero: (heroTag) =>
    set((state) => {
      const exists = state.favoriteHeroes.includes(heroTag)
      const favoriteHeroes = exists ? state.favoriteHeroes.filter((t) => t !== heroTag) : [...state.favoriteHeroes, heroTag]
      writeJsonStorage(STORAGE_KEYS.favoriteHeroes, favoriteHeroes)
      return { favoriteHeroes }
    }),

  openSlotModal: (hero, slot) => {
    const armory = resolveArmoryEntry(hero.tag, hero)
    set({
      selectedHero: hero,
      activeArmory: armory,
      activeModalSlot: slot,
      modalRarityFilter: 'all',
      modalSearchQuery: ''
    })
  },

  closeSlotModal: () => {
    set({ activeModalSlot: null, modalSearchQuery: '' })
  },

  setModalRarityFilter: (rarity) => set({ modalRarityFilter: rarity }),

  setModalSearchQuery: (query) => set({ modalSearchQuery: query }),

  openPresetModal: (heroTag = null) =>
    set({ isPresetModalOpen: true, presetModalHeroTag: typeof heroTag === 'string' && heroTag ? heroTag : null }),

  closePresetModal: () => set({ isPresetModalOpen: false, presetModalHeroTag: null }),

  toggleConsole: () => set((state) => ({ isConsoleOpen: !state.isConsoleOpen })),

  setPatchAlertVisible: (visible) => set({ patchAlertVisible: visible }),

  setUpdateModalOpen: (open: boolean) => set({ isUpdateModalOpen: open }),

  setBugReportOpen: (open: boolean) => set({ isBugReportOpen: open }),

  setGlobalSearchOpen: (open: boolean) => set({ isGlobalSearchOpen: open }),

  openAlert: (title, message) =>
    new Promise<void>((resolve) => {
      pendingDialogResolve?.(false)
      pendingDialogResolve = () => resolve()
      set({ dialog: { kind: 'alert', title, message } })
    }),

  openConfirm: (options) =>
    new Promise<boolean>((resolve) => {
      pendingDialogResolve?.(false)
      pendingDialogResolve = resolve
      set({ dialog: { kind: 'confirm', ...options } })
    }),

  resolveDialog: (confirmed) => {
    const resolve = pendingDialogResolve
    pendingDialogResolve = null
    set({ dialog: null })
    resolve?.(confirmed)
  }
})
