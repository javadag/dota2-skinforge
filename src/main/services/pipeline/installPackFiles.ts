import fs from 'fs'
import path from 'path'
import { sanitizeModFolder } from '../../../shared/constants/appConfig'
import * as gameinfo from '../dota/gameinfoService'
import * as signatures from '../dota/signatureService'
import { getBackupDir, isDotaRunningAsync, MOD_FOLDER_NAME, type ProgressCallback } from './pipelineStatus'
import type { PackedVpkResult } from './selectionBuilder'

export type PackFileInstallResult =
  { success: true; patchedCount: number; pack: PackedVpkResult } | { success: false; error: string; patchedCount?: number }

/**
 * Copies built VPK chunks into the game folder, mounts the mod folder in `gameinfo_branchspecific.gi`,
 * and refreshes `dota.signatures` with full rollback on failure.
 */
export async function installPackFiles(
  dotaGameDir: string,
  pack: PackedVpkResult,
  onProgress: ProgressCallback = () => {},
  modFolder = MOD_FOLDER_NAME
): Promise<PackFileInstallResult> {
  if (!fs.existsSync(dotaGameDir)) throw new Error('Invalid Dota 2 game directory.')
  if (await isDotaRunningAsync()) {
    throw new Error('Dota 2 is currently running. Please close Dota 2 before installing mods.')
  }

  const safeModFolder = sanitizeModFolder(modFolder)
  const backupDir = getBackupDir(dotaGameDir, safeModFolder)
  fs.mkdirSync(backupDir, { recursive: true })

  onProgress({ step: 1, total: 3, message: 'Copying VPK into the game...' })
  const targetModDir = path.join(dotaGameDir, safeModFolder)
  fs.rmSync(targetModDir, { recursive: true, force: true })
  fs.mkdirSync(targetModDir, { recursive: true })
  fs.copyFileSync(pack.dirVpk, path.join(targetModDir, 'pak01_dir.vpk'))
  if (fs.existsSync(pack.chunkVpk)) fs.copyFileSync(pack.chunkVpk, path.join(targetModDir, 'pak01_000.vpk'))

  const rollback = (restoreGameinfo: boolean): void => {
    if (restoreGameinfo) {
      try {
        gameinfo.restoreGameinfo(dotaGameDir, backupDir)
      } catch {}
    }
    try {
      fs.rmSync(targetModDir, { recursive: true, force: true })
    } catch {}
  }

  let gameinfoModified = false
  try {
    onProgress({ step: 2, total: 3, message: 'Injecting search paths into gameinfo...' })
    gameinfo.injectSearchPaths(dotaGameDir, safeModFolder, backupDir)
    gameinfoModified = true

    onProgress({ step: 3, total: 3, message: 'Updating file integrity signatures (dota.signatures)...' })
    const signed = signatures.updateSignaturesForGameinfo(dotaGameDir, backupDir)
    if (!signed.success) {
      rollback(true)
      return { success: false, error: signed.reason, patchedCount: pack.patchBlocks }
    }
  } catch (err) {
    rollback(gameinfoModified)
    throw err
  }

  return { success: true, patchedCount: pack.patchBlocks, pack }
}
