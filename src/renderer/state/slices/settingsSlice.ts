import type { StateCreator } from 'zustand'
import { resolveAppSettings, type AppSettings } from '../../../shared/settings/appSettings'
import type { IconCacheStats } from '../../../shared/ipc/payloads.types'
import type { AppStoreState } from '../useAppStore'

export interface SettingsSlice {
  dotaPath: string
  settings: AppSettings
  cacheStats: IconCacheStats | null
  assetCacheStats: IconCacheStats | null

  updateSettings: (newSettings: Partial<AppSettings>, options?: { persist?: boolean }) => void
  saveSettings: () => Promise<boolean>
  resetSettings: () => void
  selectDotaDirectory: () => Promise<void>
  clearIconCache: () => Promise<void>
  clearAssetCache: () => Promise<void>
}

export const createSettingsSlice: StateCreator<AppStoreState, [], [], SettingsSlice> = (set, get) => ({
  dotaPath: '',
  settings: resolveAppSettings(),
  cacheStats: null,
  assetCacheStats: null,

  updateSettings: (newSettings, options) => {
    const shouldPersist = options?.persist !== false
    set((state) => {
      const updated = { ...state.settings, ...newSettings }
      if (shouldPersist && window.skinforge && typeof window.skinforge.writeSettings === 'function') {
        window.skinforge.writeSettings(updated).catch(() => {})
      }
      return { settings: updated }
    })
  },

  saveSettings: async () => {
    const { settings } = get()
    try {
      if (window.skinforge && typeof window.skinforge.writeSettings === 'function') {
        await window.skinforge.writeSettings(settings)
      }
      await get().refreshStatus()
      get().addLog('Settings saved successfully.', 'success')
      return true
    } catch (e: unknown) {
      const err = e instanceof Error ? e.message : String(e)
      get().addLog(`Failed to save settings: ${err}`, 'error')
      return false
    }
  },

  resetSettings: () => {
    const state = get()
    const defaults = resolveAppSettings({ lastSeenWhatsNewVersion: state.settings.lastSeenWhatsNewVersion }, state.dotaPath)
    set({ settings: defaults })
    void get().saveSettings()
    get().addLog('Settings reset to defaults.', 'info')
  },

  selectDotaDirectory: async () => {
    if (!window.skinforge || typeof window.skinforge.selectDirectory !== 'function') return
    try {
      const res = await window.skinforge.selectDirectory()
      if (res && res.path) {
        set((state) => ({
          dotaPath: res.path,
          settings: { ...state.settings, dotaPath: res.path }
        }))
        await get().saveSettings()
        get().addLog(`Game directory updated: ${res.path}`, 'info')
      }
    } catch (e: unknown) {
      const err = e instanceof Error ? e.message : String(e)
      get().addLog(`Directory selection failed: ${err}`, 'error')
    }
  },

  clearIconCache: async () => {
    if (!window.skinforge || typeof window.skinforge.clearIconCache !== 'function') return
    try {
      const ok = await window.skinforge.clearIconCache()
      if (ok) {
        const stats = await window.skinforge.getCacheStats()
        set({ cacheStats: stats })
        get().addLog('Local icon cache cleared successfully.', 'success')
      }
    } catch (e: unknown) {
      const err = e instanceof Error ? e.message : String(e)
      get().addLog(`Failed to clear icon cache: ${err}`, 'error')
    }
  },

  clearAssetCache: async () => {
    if (!window.skinforge || typeof window.skinforge.clearAssetCache !== 'function') return
    try {
      const ok = await window.skinforge.clearAssetCache()
      if (ok) {
        const stats = await window.skinforge.getAssetCacheStats()
        set({ assetCacheStats: stats })
        get().addLog('Downloaded cosmetic asset cache cleared successfully.', 'success')
      }
    } catch (e: unknown) {
      const err = e instanceof Error ? e.message : String(e)
      get().addLog(`Failed to clear cosmetic asset cache: ${err}`, 'error')
    }
  }
})
