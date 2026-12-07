export interface VpkEntry {
  archive: number
  offset: number
  length: number
  preload: Buffer
}

export interface VpkIndex {
  entries: Map<string, VpkEntry>
  dir: string
  prefix?: string
}

export interface VpkExtractResult {
  ok: boolean
  files: string[]
}

export interface VpkListResult {
  ok: boolean
  count: number
  totalBytes: number
  entries: Array<{ path: string; len: number }>
}

export interface VpkPackEntry {
  /** Relative path inside the VPK, e.g. 'scripts/items/items_game.txt' or 'models/heroes/axe/axe.vmdl_c' */
  vpkPath: string
  /** Source of data: absolute file path on disk, or Buffer in memory */
  source: string | Buffer
}

export interface VpkPackResult {
  ok: boolean
  filesCount: number
  dirVpk: string
  chunkVpk: string
}

export const VPK_MAGIC = 0x55aa1234

/** Stock item schema entry used by the desktop pipeline and catalog tools. */
export const ITEMS_GAME_VPK_PATH = 'scripts/items/items_game.txt'
