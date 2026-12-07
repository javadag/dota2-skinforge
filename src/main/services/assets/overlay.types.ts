import type { VpkIndex } from '../dota/vpkService'
import type { OverlaySummary } from '../../../shared/ipc/payloads.types'
import type { ReconnectRule } from '../../../shared/armory/reconnectRules'

export interface PathMapping {
  /** Source path (relative to the group folder for aliases, or inside Valve's VPK for valveCopies). */
  src: string
  /** Destination game-relative path inside the staging directory. */
  dst: string
}

export interface DirAlias {
  /** Source directory relative to the group folder. */
  srcDir: string
  /** Destination directory inside the staging directory. */
  dstDir: string
  /** Basenames copied 1-to-1 from `srcDir/<file>` to `dstDir/<file>`. */
  files: string[]
}

export interface CompanionRefit {
  name: string
  /** Wearable slot supplied by the refit, when it replaces the selected model. */
  slot?: string
  files: string[]
  aliases?: PathMapping[]
  dirAliases?: DirAlias[]
  valveCopies?: PathMapping[]
  patchIds?: string[]
  styles?: Record<
    string,
    { files?: string[]; aliases?: PathMapping[]; dirAliases?: DirAlias[]; patch?: string; valveCopies?: PathMapping[] }
  >
}

export interface CosmeticAssetEntry {
  name: string
  hero: string
  /** Folder inside the source pack that holds the files. */
  group: string
  /** Stage supporting resources while keeping normal wearable model and schema handling. */
  resourcesOnly?: boolean
  /** items_game patch shipped with the group; applied on top of the compiled schema. */
  patch?: string
  /** Default item block IDs in `patch` that belong to the base Arcana/Persona/Set. */
  basePatchIds?: string[]
  /** Ability names in the base patch whose icon can come from an explicitly selected wearable. */
  preferWearableAbilityIcons?: string[]
  reason?: string
  files: string[]
  /** Extra destination paths populated by copying a file from `files`. */
  aliases?: PathMapping[]
  /** Grouped directory-to-directory file aliases sharing `(srcDir, dstDir)`. */
  dirAliases?: DirAlias[]
  /** Destination paths populated by extracting `src` from Valve's `pak01_dir.vpk`. */
  valveCopies?: PathMapping[]
  /** Companion item ID -> refitted assets activated when both the base item and companion item are picked. */
  refits?: Record<string, CompanionRefit>
  styles?: Record<
    string,
    { files?: string[]; aliases?: PathMapping[]; dirAliases?: DirAlias[]; patch?: string; valveCopies?: PathMapping[] }
  >
}

export interface EmptySlotRoute {
  hostSlot: string
  model: string
}

export interface CosmeticAssetsManifest {
  $comment?: string
  reconnectRules?: ReconnectRule[]
  /** Empty-slot wearable routes (`"<hero>/<slot>"` -> host slot + additional_wearable model). */
  emptySlotRoutes?: Record<string, EmptySlotRoute>
  globalFiles?: string[]
  /** Valve copies staged once whenever a cosmetic overlay is active. */
  globalValveCopies?: PathMapping[]
  /** Persona selectors whose loadouts accept only official Persona-slot items. */
  personaSlotsOnlyIds?: number[]
  /** Armory set ID -> pieces omitted when Skinforge hydrates that set in the picker. */
  setExcludedItems?: Record<string, Array<{ slot: string; id: number }>>
  items: Record<string, CosmeticAssetEntry>
}

export interface OverlayPatch {
  text: string
  /** When defined, only these item block IDs from `text` may be merged into items_game.txt. */
  onlyIds?: Set<string>
  /** Manifest item ID that owns this patch, used to scope persona vs regular overlay fallbacks. */
  itemId?: string
}

export interface OverlayResult {
  items: OverlaySummary[]
  copied: number
  bytes: number
  missing: string[]
  entries: Array<{ vpkPath: string; source: string | Buffer }>
  /** Raw items_game patches shipped with each overlay group, paired with their allowed block IDs. */
  patches: OverlayPatch[]
  /** `${hero}/${slot}` keys fulfilled by a companion refit so vanilla ModelSwaps do not overwrite them. */
  refitSlots: Set<string>
  /** Default item IDs explicitly owned by an active companion refit's `patchIds`. */
  refitPatchIds: Set<string>
}

export interface ApplyOverlayOptions {
  /** Path to Valve's `pak01_dir.vpk` for resolving `valveCopies`. */
  dotaVpk?: string
  /** Preloaded VpkIndex (used by tests or shared across build steps). */
  vpkIndex?: VpkIndex
  /** Override manifest (used by tests). */
  manifest?: CosmeticAssetsManifest
  styles?: Map<number, number> | Record<string, number>
}
