import type { HeroAbilityIconOverrides } from '../../../shared/armory/abilityIcons'
import type { OverlaySummary, SkippedCosmeticSelection } from '../../../shared/ipc/payloads.types'

export interface SelectionPick {
  hero: string
  slot: string
  item: string
  style?: number
  prismaticColor?: string
}

export interface BuildSelectionOptions {
  dotaGameDir: string
  picks: SelectionPick[]
  abilityIcons?: HeroAbilityIconOverrides
  outDir?: string
  signal?: AbortSignal
  ensurePackages?: (groups: string[], onProgress: (message: string) => void) => Promise<void>
}

export interface SelectionReport {
  /** Item blocks rewritten, plus the engine's warnings/skips. */
  patchedCount: number
  itemsTouched: number
  applied: Array<{ hero: string; slot: string; itemName: string; targetId: string; reason: string }>
  skipped: SkippedCosmeticSelection[]
  warnings: string[]
  /** Root models copied into the pack for arcanas/personas. */
  modelOverrides: number
  /** Cosmetic models written over a vanilla slot path (the reconnect-safe delivery). */
  modelSwaps: number
  /** Arcana/persona asset overlays that were copied in. */
  overlays: OverlaySummary[]
  overlayFiles: number
  overlayBytes: number
  overlayMissing: string[]
  validation?: { ok: boolean; errors: string[] }
}

export interface PackedVpkResult {
  outDir: string
  dirVpk: string
  chunkVpk: string
  files: number
  bytes: number
  patchBlocks: number
  itemsGameBytes: number
  packBytes: number
}

export interface BuildSelectionResult extends PackedVpkResult {
  report: SelectionReport
}
