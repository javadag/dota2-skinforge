/**
 * Dota 2 SkinForge — Central Zustand Store (Sliced Architecture)
 * Composes domain slices: navigation, loadout, presets, settings, pipeline, update, logs.
 */

import { create } from 'zustand'
import { listCategories, listHeroes } from '../../shared/armory/armoryCatalog'
import { resolveAppSettings, type AppSettings } from '../../shared/settings/appSettings'
import type { StepProgress } from '../../shared/ipc/payloads.types'
import { createLoadoutSlice, type LoadoutSlice } from '../features/armory/state/loadoutSlice'
import { createLogsSlice, type LogsSlice } from './slices/logsSlice'
import { createNavigationSlice, type NavigationSlice } from './slices/navigationSlice'
import { createPipelineSlice, isPatchReset, type PipelineSlice } from './slices/pipelineSlice'
import { createPresetsSlice, type PresetsSlice } from '../features/presets/state/presetsSlice'
import { createSettingsSlice, type SettingsSlice } from './slices/settingsSlice'
import { createUpdateSlice, type UpdateSlice } from './slices/updateSlice'

interface InitAppSlice {
  initApp: () => Promise<void>
}

export type AppStoreState = NavigationSlice &
  LoadoutSlice &
  PresetsSlice &
  SettingsSlice &
  PipelineSlice &
  UpdateSlice &
  LogsSlice &
  InitAppSlice

// Re-export domain types and helpers used by components and tests
export { type AttributeFilter } from './slices/navigationSlice'
export { isPatchReset } from './slices/pipelineSlice'

let unsubscribeInstallProgress: (() => void) | undefined
let unsubscribeStatusChanged: (() => void) | undefined
let initAppPromise: Promise<void> | null = null

export const useAppStore = create<AppStoreState>((set, get, store) => ({
  ...createNavigationSlice(set, get, store),
  ...createLoadoutSlice(set, get, store),
  ...createPresetsSlice(set, get, store),
  ...createSettingsSlice(set, get, store),
  ...createPipelineSlice(set, get, store),
  ...createUpdateSlice(set, get, store),
  ...createLogsSlice(set, get, store),

  initApp: async () => {
    if (initAppPromise) return initAppPromise
    initAppPromise = (async () => {
      const { addLog } = get()
      try {
        // Progress IPC listener
        if (window.skinforge && typeof window.skinforge.onInstallProgress === 'function') {
          unsubscribeInstallProgress?.()
          unsubscribeInstallProgress = window.skinforge.onInstallProgress((data: StepProgress) => {
            if (data && data.total) {
              set({ progress: data })
              addLog(`[${data.step}/${data.total}] ${data.message}`, 'info')
            }
          })
        }

        if (window.skinforge && typeof window.skinforge.onStatusChanged === 'function') {
          unsubscribeStatusChanged?.()
          unsubscribeStatusChanged = window.skinforge.onStatusChanged((liveStatus) => {
            const prevRunning = get().status?.dotaRunning
            set({ status: liveStatus, patchAlertVisible: isPatchReset(liveStatus, get().settings.autoDetect) })
            if (prevRunning && !liveStatus.dotaRunning) {
              addLog('Dota 2 closed — ready to apply or restore mods.', 'info')
            }
          })
        }

        if (!window.skinforge || typeof window.skinforge.getInitialData !== 'function') {
          throw new Error('IPC bridge window.skinforge is not available.')
        }

        // The roster comes from bundled data, so render it without waiting on IPC.
        const heroes = listHeroes()
        const categories = listCategories()
        set({ heroes, categories })

        const initial = await window.skinforge.getInitialData()
        const dotaPath = initial.dotaPath || ''
        const status = initial.status

        let savedSettings: Partial<AppSettings> = {}
        try {
          savedSettings = (await window.skinforge.readSettings()) || {}
        } catch {
          // ignore
        }

        const settings = resolveAppSettings(savedSettings, dotaPath)
        set({ dotaPath, status, patchAlertVisible: isPatchReset(status, settings.autoDetect), settings })

        const installedVersion = window.appInfo?.version
        if (installedVersion && settings.lastSeenWhatsNewVersion !== installedVersion) {
          void get().loadWhatsNew(installedVersion)
        }

        // Cache stats only appear in Settings; never block startup on them.
        window.skinforge
          .getCacheStats()
          .then((cacheStats) => set({ cacheStats }))
          .catch(() => {})
        if (typeof window.skinforge.getAssetCacheStats === 'function') {
          window.skinforge
            .getAssetCacheStats()
            .then((assetCacheStats) => set({ assetCacheStats }))
            .catch(() => {})
        }

        addLog(`Loaded ${heroes.length} heroes from local database.`, 'success')
        if (dotaPath) {
          addLog(`Dota 2 installation identified: ${dotaPath}`, 'info')
        } else {
          addLog('Dota 2 directory not automatically found. Please set it in Settings.', 'warn')
        }

        // Check for updates automatically in background if enabled
        const currentSettings = get().settings
        if (currentSettings.autoCheckUpdates) {
          setTimeout(() => {
            get().checkForUpdates(false)
          }, 1500)
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        addLog(`Initialization error: ${msg}`, 'error')
      }
    })()
    return initAppPromise
  }
}))
