import type { PatchReason as PlanPatchReason, SkippedSelection } from './plan'
import type { SchemaIndex } from './schema'
import type { VdfDocument } from './vdf'

export type PatchReason = PlanPatchReason | 'hero-model-anchor' | 'model-swap'

/**
 * A cosmetic whose model is delivered by replacing a file the client already loads,
 * instead of by pointing an item block at a new model path.
 *
 * `items_game` cannot be trusted to introduce a model path for a slot the player does
 * not really own: the client only precaches the hero's own default model paths, so a
 * remapped `model_player` renders on the first spawn and falls back to the ERROR model
 * once the match is reloaded. Writing the cosmetic's bytes to the vanilla path keeps the
 * schema untouched and always resolves.
 */
export interface ModelSwap {
  hero: string
  slot: string
  itemName: string
  /** Vanilla model path from the target default item — the path the client precaches. */
  destModel: string
  /** Valve's model file to place at `destModel`. */
  sourceModel: string
}

export interface AppliedPatch {
  hero: string
  slot: string
  itemName: string
  targetId: string
  reason: PatchReason
  style: number
}

export interface EntityModelOverride {
  hero: string
  baseModel: string
  overrideModel: string
}

export interface CompileReport {
  patchedCount: number
  /** Distinct items_game.txt item blocks rewritten. */
  itemsTouched: number
  applied: AppliedPatch[]
  warnings: string[]
  skipped: SkippedSelection[]
  validation: ValidationResult
  entityModelOverrides: EntityModelOverride[]
  /** Cosmetic models that must be copied onto a vanilla model path in the pack. */
  modelSwaps: ModelSwap[]
}

export interface ValidationResult {
  ok: boolean
  itemCountBefore: number
  itemCountAfter: number
  errors: string[]
}

export interface CompileResult {
  content: string
  report: CompileReport
}

export interface CompileOptions {
  /** Pre-parsed VDF document to avoid parsing the ~50 MB `items_game.txt` twice. */
  document?: VdfDocument
  /** Pre-built schema index matching `document`. */
  schema?: SchemaIndex
  /** Contents of dota_english.txt, so style names resolve to readable labels. */
  localizationText?: string
  /**
   * Item ids whose model files are replaced on disk by an asset overlay. Their body swap
   * needs no `entity_model` anchor: the client loads the arcana body from the hero's own
   * model path, which the overlay already overwrites.
   */
  overlayIds?: Iterable<number | string>
  personaSlotsOnlyIds?: Iterable<number | string>
}
