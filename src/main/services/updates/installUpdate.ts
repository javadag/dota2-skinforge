import type { InstallUpdateResult } from '../../../shared/ipc/updatePayloads.types'
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { getElectronApp, getUpdatesDir } from '../app/appPaths'
import { buildPortableReplaceScript } from './portableReplaceScript'
import { SHA256_HEX, validateUpdateInstallPath, verifiedDownload, verifyFileSha256 } from './updateVerification'

export interface InstallUpdateOptions {
  updatesDir?: string
  skipSpawn?: boolean
  /** Require the file and checksum to match the latest verified `downloadUpdate()` result. */
  requireVerifiedRelease?: boolean
  /** Override `PORTABLE_EXECUTABLE_FILE` in tests. */
  portableTargetPath?: string
}

export function cleanupStaleUpdates(updatesDir?: string): void {
  const dir = getUpdatesDir(updatesDir)
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir)) {
    const lower = entry.toLowerCase()
    if (!lower.endsWith('.exe') && !lower.endsWith('.cmd')) continue
    try {
      fs.unlinkSync(path.join(dir, entry))
    } catch {
      // Ignore locked executables or active update scripts still finishing an install
    }
  }
}

async function spawnDetachedExecutable(filePath: string, args: string[] = []): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(filePath, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: args.length > 0,
      // Avoid inheriting the portable app's extracted temp directory as cwd so NSIS can clean it up on exit.
      cwd: os.tmpdir()
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

export async function installUpdate(
  filePath: string,
  expectedSha256?: string,
  options?: InstallUpdateOptions
): Promise<InstallUpdateResult> {
  try {
    const updatesDir = getUpdatesDir(options?.updatesDir)

    if (!validateUpdateInstallPath(filePath, updatesDir)) {
      return {
        ok: false,
        error: 'Security violation: update executable must be a valid .exe inside the updates directory.'
      }
    }

    if (!fs.existsSync(filePath)) {
      return { ok: false, error: 'Downloaded update file not found.' }
    }

    let resolvedSha = expectedSha256?.trim().toLowerCase()
    if (options?.requireVerifiedRelease) {
      if (!verifiedDownload.latest || path.resolve(filePath) !== verifiedDownload.latest.filePath) {
        return { ok: false, error: 'Security violation: update file was not produced by a verified download.' }
      }
      resolvedSha = verifiedDownload.latest.sha256
    }

    if (!resolvedSha || !SHA256_HEX.test(resolvedSha)) {
      return {
        ok: false,
        error: 'Integrity check failed: missing release SHA-256 checksum.'
      }
    }

    const isValid = await verifyFileSha256(filePath, resolvedSha)
    if (!isValid) {
      return {
        ok: false,
        error: 'Integrity check failed: binary SHA-256 does not match release checksum.'
      }
    }

    if (options?.skipSpawn) {
      return { ok: true }
    }

    const portableTarget = options?.portableTargetPath ?? process.env.PORTABLE_EXECUTABLE_FILE
    const isPortableSelfUpdate =
      process.platform === 'win32' &&
      path.basename(filePath).toLowerCase().includes('portable') &&
      Boolean(portableTarget) &&
      portableTarget!.toLowerCase().endsWith('.exe') &&
      path.resolve(portableTarget!) !== path.resolve(filePath)

    if (isPortableSelfUpdate) {
      console.log(`[UpdateService] Replacing portable executable ${portableTarget} from ${filePath}`)
      const scriptPath = path.join(updatesDir, 'portable-update.cmd')
      fs.writeFileSync(scriptPath, buildPortableReplaceScript(filePath, portableTarget!), 'utf8')
      const cmdExe = process.env.ComSpec || 'cmd.exe'
      await spawnDetachedExecutable(cmdExe, ['/d', '/c', scriptPath])
    } else {
      console.log(`[UpdateService] Launching verified update installer: ${filePath}`)
      try {
        await spawnDetachedExecutable(filePath)
      } catch (spawnErr: unknown) {
        const code = (spawnErr as NodeJS.ErrnoException | null)?.code
        if (process.platform === 'win32' && code === 'EACCES') {
          // NSIS installers requiring UAC elevation fail direct spawn with EACCES; ShellExecute prompts UAC.
          const electron = require('electron') as typeof import('electron')
          const openError = await electron.shell.openPath(filePath)
          if (openError) throw new Error(openError, { cause: spawnErr })
        } else {
          throw spawnErr
        }
      }
    }

    const electronApp = getElectronApp()
    setTimeout(() => {
      electronApp?.quit()
    }, 500)

    return { ok: true }
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
