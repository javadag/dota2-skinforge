import type { ArmoryEntry, RawCategoryEntry } from '../armory/armory.types'
import type { SetExclusionsMap } from '../armory/heroSetsCore'
import type { ReconnectRule } from '../armory/reconnectRules'
import type { AppConfig } from '../constants/appConfig'

export interface StepProgress {
  step: number
  total: number
  message: string
}

export type ProgressCallback = (progress: StepProgress) => void

export interface PipelineStatus {
  validDotaDir: boolean
  dotaRunning: boolean
  installed: boolean
  signaturesBypassed: boolean
  gameinfoConfigured: boolean
  vpkFileExists?: boolean
}

export interface SkippedCosmeticSelection {
  hero: string
  slot: string
  itemName?: string
  reason: string
}

export interface OverlaySummary {
  id: string
  name: string
  hero: string
}

export interface InstallReportPayload {
  patchedCount: number
  itemsTouched?: number
  warnings?: string[]
  skipped?: SkippedCosmeticSelection[]
  modelOverrides?: number
  modelSwaps?: number
  overlays?: OverlaySummary[]
  overlayFiles?: number
  overlayBytes?: number
  overlayMissing?: string[]
}

export type ModInstallResult =
  | { success: true; patchedCount: number; report?: InstallReportPayload }
  | { success: false; error: string; patchedCount?: number; cancelled?: boolean }

export type ModUninstallResult = { success: true } | { success: false; error: string }

export interface SelectDirectoryResult {
  path: string
  isValid: boolean
}

export interface InitialDataPayload {
  appInfo: AppConfig
  dotaPath: string | null
  status: PipelineStatus
}

export interface CatalogDataPayload {
  heroes: Record<string, ArmoryEntry>
  other: Record<string, RawCategoryEntry>
  reconnectRules: ReconnectRule[]
  setExcludedItems: SetExclusionsMap
}

export interface IconCacheStats {
  count: number
  sizeBytes: number
  formattedSize: string
}
