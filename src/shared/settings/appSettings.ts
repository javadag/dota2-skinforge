import { APP_CONFIG } from '../constants/appConfig'
import { DEFAULT_LAUNCH_OPTIONS, type LaunchOptionsSettings } from './launchOptions'

export interface AppSettings {
  dotaPath: string
  modFolder: string
  autoDetect: boolean
  launchAfter: boolean
  confirmRestore: boolean
  autoCheckUpdates: boolean
  lastSeenWhatsNewVersion?: string
  launchOptions?: LaunchOptionsSettings
  /** Optional custom proxy URL (e.g. `socks5://127.0.0.1:1080` or `http://127.0.0.1:7890`). Empty uses system proxy. */
  proxyUrl?: string
}

export type AppSettingsPayload = Partial<AppSettings>

export function resolveAppSettings(saved: AppSettingsPayload = {}, detectedDotaPath = ''): AppSettings {
  return {
    dotaPath: typeof saved.dotaPath === 'string' && saved.dotaPath ? saved.dotaPath : detectedDotaPath,
    modFolder: typeof saved.modFolder === 'string' ? saved.modFolder : APP_CONFIG.modFolder,
    autoDetect: typeof saved.autoDetect === 'boolean' ? saved.autoDetect : true,
    launchAfter: typeof saved.launchAfter === 'boolean' ? saved.launchAfter : false,
    confirmRestore: typeof saved.confirmRestore === 'boolean' ? saved.confirmRestore : true,
    autoCheckUpdates: typeof saved.autoCheckUpdates === 'boolean' ? saved.autoCheckUpdates : true,
    lastSeenWhatsNewVersion: typeof saved.lastSeenWhatsNewVersion === 'string' ? saved.lastSeenWhatsNewVersion : undefined,
    launchOptions: { ...DEFAULT_LAUNCH_OPTIONS, ...saved.launchOptions },
    proxyUrl: typeof saved.proxyUrl === 'string' ? saved.proxyUrl : ''
  }
}
