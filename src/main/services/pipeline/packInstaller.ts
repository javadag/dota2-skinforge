/**
 * Dota 2 SkinForge — Pack Installer & Uninstaller
 * Orchestrates build worker execution, cancellation, VPK installation, and vanilla restore.
 */

import fs from 'fs'
import path from 'path'
import { countAbilityIconOverrides, type HeroAbilityIconOverrides } from '../../../shared/armory/abilityIcons'
import type { HeroCustomizationsMap } from '../../../shared/armory/customization'
import { sanitizeModFolder } from '../../../shared/constants/appConfig'
import * as gameinfo from '../dota/gameinfoService'
import * as signatures from '../dota/signatureService'
import { isCancelledError, throwIfAborted } from './cancelError'
import { installPackFiles } from './installPackFiles'
import { getBackupDir, isDotaRunningAsync, MOD_FOLDER_NAME, type ProgressCallback } from './pipelineStatus'
import { runPackBuilder } from './runPackBuilderWorker'
import type { PackedVpkResult, SelectionPick, SelectionReport } from './selectionBuilder'

let pipelineBusy = false
let activeInstallController: AbortController | null = null

export function cancelActiveInstall(): boolean {
  if (!activeInstallController) return false
  activeInstallController.abort()
  return true
}

async function withPipelineLock<T>(fn: () => Promise<T>): Promise<T> {
  if (pipelineBusy) throw new Error('Another install or uninstall operation is already in progress.')
  pipelineBusy = true
  try {
    return await fn()
  } finally {
    pipelineBusy = false
  }
}

export type InstallResult =
  | { success: true; patchedCount: number; pack: PackedVpkResult; report?: SelectionReport }
  | { success: false; error: string; patchedCount?: number; cancelled?: boolean }

export type UninstallResult = { success: true } | { success: false; error: string }

export interface InstallOptions {
  abilityIcons?: HeroAbilityIconOverrides
  /** Folder name inside `game/`. Defaults to the app config (`skinforge`). */
  modFolder?: string
}

export async function installPack(
  dotaGameDir: string,
  pack: PackedVpkResult,
  onProgress: ProgressCallback = () => {},
  modFolder = MOD_FOLDER_NAME
): Promise<InstallResult> {
  return withPipelineLock(() => installPackFiles(dotaGameDir, pack, onProgress, modFolder))
}

export async function installMods(
  dotaGameDir?: string | null,
  equipped: Record<string, Record<string, string>> = {},
  customizations: HeroCustomizationsMap = {},
  onProgress: ProgressCallback = () => {},
  options: InstallOptions = {}
): Promise<InstallResult> {
  return withPipelineLock(async () => {
    if (!dotaGameDir || !fs.existsSync(dotaGameDir)) throw new Error('Invalid Dota 2 game directory.')
    if (await isDotaRunningAsync()) {
      throw new Error('Dota 2 is currently running. Please close Dota 2 before installing mods.')
    }

    const picks: SelectionPick[] = []
    for (const [hero, slots] of Object.entries(equipped)) {
      for (const [slot, item] of Object.entries(slots || {})) {
        if (!item) continue
        picks.push({
          hero,
          slot,
          item,
          style: customizations?.[hero]?.[slot]?.style,
          prismaticColor: customizations?.[hero]?.[slot]?.prismaticColor
        })
      }
    }
    if (!picks.length && !countAbilityIconOverrides(options.abilityIcons ?? {})) {
      return { success: false, error: 'No cosmetics or ability icons selected.' }
    }

    const BUILD_STEPS = 5
    const TOTAL_STEPS = BUILD_STEPS + 3
    const controller = new AbortController()
    activeInstallController = controller

    try {
      const pack = await runPackBuilder({ dotaGameDir, picks, abilityIcons: options.abilityIcons, signal: controller.signal }, (p) =>
        onProgress({ step: p.step, total: TOTAL_STEPS, message: p.message })
      )
      try {
        throwIfAborted(controller.signal)
        // Once writing into the game directory starts, disallow mid-write cancellation.
        activeInstallController = null
        const result = await installPackFiles(
          dotaGameDir,
          pack,
          (p) => onProgress({ step: BUILD_STEPS + p.step, total: TOTAL_STEPS, message: p.message }),
          options.modFolder
        )
        return result.success ? { ...result, report: pack.report } : result
      } finally {
        fs.rmSync(pack.outDir, { recursive: true, force: true })
      }
    } catch (err) {
      if (isCancelledError(err) || controller.signal.aborted) {
        return { success: false, cancelled: true, error: 'Operation cancelled.' }
      }
      throw err
    } finally {
      if (activeInstallController === controller) activeInstallController = null
    }
  })
}

export async function uninstallMods(
  dotaGameDir?: string | null,
  onProgress: ProgressCallback = () => {},
  modFolder = MOD_FOLDER_NAME
): Promise<UninstallResult> {
  return withPipelineLock(async () => {
    if (!dotaGameDir || !fs.existsSync(dotaGameDir)) throw new Error('Invalid Dota 2 game directory.')
    if (await isDotaRunningAsync()) {
      throw new Error('Dota 2 is currently running. Please close Dota 2 before uninstalling mods.')
    }

    const safeModFolder = sanitizeModFolder(modFolder)
    const backupDir = getBackupDir(dotaGameDir, safeModFolder)

    onProgress({ step: 1, total: 3, message: 'Restoring gameinfo search paths...' })
    gameinfo.restoreGameinfo(dotaGameDir, backupDir)

    onProgress({ step: 2, total: 3, message: 'Restoring signature verification...' })
    signatures.restoreSignatures(dotaGameDir, backupDir)

    onProgress({ step: 3, total: 3, message: 'Removing mod VPK folder...' })
    const targetModDir = path.join(dotaGameDir, safeModFolder)
    if (fs.existsSync(targetModDir)) fs.rmSync(targetModDir, { recursive: true, force: true })
    if (fs.existsSync(backupDir)) fs.rmSync(backupDir, { recursive: true, force: true })

    return { success: true }
  })
}
