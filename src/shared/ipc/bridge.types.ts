import type { BugReportResult } from '../bugReports'
import type { HeroAbilityIcons, HeroAbilityIconOverrides } from '../armory/abilityIcons'
import type { HeroCustomizationsMap } from '../armory/customization'
import type { AppSettingsPayload } from '../settings/appSettings'
import type {
  CatalogDataPayload,
  IconCacheStats,
  InitialDataPayload,
  ModInstallResult,
  ModUninstallResult,
  PipelineStatus,
  SelectDirectoryResult,
  StepProgress
} from './payloads.types'
import type {
  DownloadUpdateInput,
  DownloadUpdateResult,
  InstallUpdateInput,
  InstallUpdateResult,
  ReleaseNotesInfo,
  UpdateDownloadProgress,
  UpdateInfo
} from './updatePayloads.types'
import type {
  BugReportContext,
  BugReportContextInput,
  BugScreenshotResult,
  BugReportSubmitInput,
  BugReportListResult,
  BugReportCommentInput,
  BugReportCommentResult
} from './bugReportPayloads.types'

export interface SkinforgeBridge {
  getInitialData: () => Promise<InitialDataPayload>
  getCatalogData: () => Promise<CatalogDataPayload>
  checkStatus: (customPath?: string) => Promise<PipelineStatus>
  selectDirectory: () => Promise<SelectDirectoryResult | null>
  getHeroAbilityIcons: (
    customPath: string,
    hero: string,
    slots: Record<string, string>,
    styles: Record<string, { style?: number }>
  ) => Promise<HeroAbilityIcons | null>
  installMods: (
    customPath?: string,
    equipped?: Record<string, Record<string, string>>,
    customizations?: HeroCustomizationsMap,
    abilityIcons?: HeroAbilityIconOverrides
  ) => Promise<ModInstallResult>
  cancelInstall: () => Promise<boolean>
  uninstallMods: (customPath?: string) => Promise<ModUninstallResult>
  openExternal: (url: string) => Promise<void>
  launchDota: (launchArgs?: string) => Promise<{ success: boolean; method?: string; error?: string }>
  readSettings: () => Promise<AppSettingsPayload>
  writeSettings: (settings: AppSettingsPayload) => Promise<{ ok: true } | { ok: false; error: string }>
  getCacheStats: () => Promise<IconCacheStats>
  clearIconCache: () => Promise<boolean>
  getAssetCacheStats: () => Promise<IconCacheStats>
  clearAssetCache: () => Promise<boolean>
  onInstallProgress: (callback: (progress: StepProgress) => void) => () => void
  onStatusChanged: (callback: (status: PipelineStatus) => void) => () => void
  checkForUpdates: () => Promise<UpdateInfo>
  getReleaseNotes: (version: string) => Promise<ReleaseNotesInfo>
  downloadUpdate: (payload: DownloadUpdateInput) => Promise<DownloadUpdateResult>
  installUpdate: (payload: InstallUpdateInput) => Promise<InstallUpdateResult>
  getBugReportContext: (input?: BugReportContextInput) => Promise<BugReportContext>
  captureBugScreenshot: () => Promise<BugScreenshotResult>
  pickBugScreenshot: () => Promise<BugScreenshotResult>
  submitBugReport: (input: BugReportSubmitInput) => Promise<BugReportResult>
  listBugReports: () => Promise<BugReportListResult>
  commentOnBugReport: (input: BugReportCommentInput) => Promise<BugReportCommentResult>
  onUpdateProgress: (callback: (progress: UpdateDownloadProgress) => void) => () => void
}
