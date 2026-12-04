/**
 * Steam & Dota 2 Installation, Process Detection, and Launch Service
 */

import { execFile, execSync, spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { promisify } from 'util'
import { readStoredSettings } from '../app/settingsService'

const execFileAsync = promisify(execFile)
const DEFAULT_STEAM_PATH = 'C:\\Program Files (x86)\\Steam'

export function getLinuxSteamPaths(homeDir: string = os.homedir()): string[] {
  return [
    path.join(homeDir, '.local', 'share', 'Steam'),
    path.join(homeDir, '.steam', 'steam'),
    path.join(homeDir, '.steam', 'debian-installation'),
    path.join(homeDir, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'),
    path.join(homeDir, 'snap', 'steam', 'common', '.local', 'share', 'Steam')
  ]
}

function parseSteamRegistryOutput(output: string): string | null {
  const match = output.match(/SteamPath\s+REG_SZ\s+(.+)/i)
  return match?.[1] ? match[1].trim().replace(/\//g, '\\') : null
}

export function getSteamPathFromRegistry(): string | null {
  try {
    const output = execSync('reg query "HKCU\\Software\\Valve\\Steam" /v SteamPath', {
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 3000
    })
    return parseSteamRegistryOutput(output)
  } catch {
    return null
  }
}

export async function getSteamPathFromRegistryAsync(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 3000
    })
    return parseSteamRegistryOutput(stdout)
  } catch {
    return null
  }
}

export function parseLibraryFolders(vdfContent: string): string[] {
  const libraries: string[] = []
  const pathRegex = /"path"\s+"([^"]+)"/g
  let match: RegExpExecArray | null
  while ((match = pathRegex.exec(vdfContent)) !== null) {
    libraries.push(match[1].replace(/\\\\/g, '\\'))
  }
  return libraries
}

export function isValidDotaGameDir(dirPath?: string | null): boolean {
  if (!dirPath || !fs.existsSync(dirPath)) return false
  const dotaDir = path.join(dirPath, 'dota')
  const gameinfo = path.join(dotaDir, 'gameinfo.gi')
  return fs.existsSync(dotaDir) && fs.existsSync(gameinfo)
}

export function detectDotaPathWithSteamRoots(steamRoots: string[], platform: NodeJS.Platform = process.platform): string | null {
  const candidates: string[] = []
  const seen = new Set<string>()
  const addCandidate = (candidate: string) => {
    const resolved = path.resolve(candidate)
    if (seen.has(resolved)) return
    seen.add(resolved)
    candidates.push(resolved)
  }

  for (const steamPath of steamRoots) {
    const vdfPath = path.join(steamPath, 'steamapps', 'libraryfolders.vdf')
    if (fs.existsSync(vdfPath)) {
      try {
        const content = fs.readFileSync(vdfPath, 'utf-8')
        for (const lib of parseLibraryFolders(content)) {
          addCandidate(path.join(lib, 'steamapps', 'common', 'dota 2 beta', 'game'))
        }
      } catch {
        // Ignore VDF read error
      }
    }
    addCandidate(path.join(steamPath, 'steamapps', 'common', 'dota 2 beta', 'game'))
  }

  if (platform === 'win32') {
    for (const drive of ['C', 'D', 'E', 'F', 'G']) {
      addCandidate(`${drive}:\\SteamLibrary\\steamapps\\common\\dota 2 beta\\game`)
      addCandidate(`${drive}:\\Program Files (x86)\\Steam\\steamapps\\common\\dota 2 beta\\game`)
      addCandidate(`${drive}:\\Steam\\steamapps\\common\\dota 2 beta\\game`)
    }
  }

  for (const cand of candidates) {
    if (isValidDotaGameDir(cand)) return cand
  }
  return null
}

export function detectDotaPath(): string | null {
  if (process.platform === 'linux') {
    return detectDotaPathWithSteamRoots(getLinuxSteamPaths(), 'linux')
  }
  const steamPath = getSteamPathFromRegistry() || DEFAULT_STEAM_PATH
  return detectDotaPathWithSteamRoots([steamPath], process.platform)
}

export async function detectDotaPathAsync(): Promise<string | null> {
  if (process.platform === 'linux') {
    return detectDotaPathWithSteamRoots(getLinuxSteamPaths(), 'linux')
  }
  const steamPath = (await getSteamPathFromRegistryAsync()) || DEFAULT_STEAM_PATH
  return detectDotaPathWithSteamRoots([steamPath], process.platform)
}

/**
 * Resolve the effective Dota 2 game directory without blocking the main thread:
 * explicit valid IPC path -> persisted valid custom path -> automatic detection.
 */
export async function resolveDotaPathAsync(customPath?: string | null): Promise<string | null> {
  if (typeof customPath === 'string' && customPath.trim() && isValidDotaGameDir(customPath.trim())) {
    return path.resolve(customPath.trim())
  }
  const saved = readStoredSettings().dotaPath
  if (typeof saved === 'string' && saved.trim() && isValidDotaGameDir(saved.trim())) {
    return path.resolve(saved.trim())
  }
  return detectDotaPathAsync()
}

export function hasDotaProcessInPsOutput(psOutput: string): boolean {
  for (const line of psOutput.split(/\r?\n/)) {
    const name = line.trim().toLowerCase()
    if (name === 'dota2' || name === 'dota2.exe') return true
  }
  return false
}

export function isDotaRunning(): boolean {
  if (process.platform !== 'win32') {
    try {
      const output = execSync('ps -eo comm=', {
        encoding: 'utf-8',
        timeout: 3000
      })
      return hasDotaProcessInPsOutput(output)
    } catch {
      return false
    }
  }
  try {
    const output = execSync('tasklist /FI "IMAGENAME eq dota2.exe" /NH', {
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 3000
    })
    return output.toLowerCase().includes('dota2.exe')
  } catch {
    return false
  }
}

export async function isDotaRunningAsync(): Promise<boolean> {
  if (process.platform !== 'win32') {
    try {
      const { stdout } = await execFileAsync('ps', ['-eo', 'comm='], {
        encoding: 'utf-8',
        timeout: 3000
      })
      return hasDotaProcessInPsOutput(stdout)
    } catch {
      return false
    }
  }
  try {
    const { stdout } = await execFileAsync('tasklist', ['/FI', 'IMAGENAME eq dota2.exe', '/NH'], {
      encoding: 'utf-8',
      windowsHide: true,
      timeout: 3000
    })
    return stdout.toLowerCase().includes('dota2.exe')
  } catch {
    return false
  }
}

export async function findSteamExe(): Promise<string | null> {
  if (process.platform !== 'win32') {
    const linuxCandidates = ['/usr/bin/steam', '/usr/games/steam', '/usr/local/bin/steam']
    for (const candidate of linuxCandidates) {
      if (fs.existsSync(candidate)) return candidate
    }
    return null
  }

  const regPath = await getSteamPathFromRegistryAsync()
  const candidates = [
    regPath ? path.join(regPath, 'steam.exe') : null,
    'C:\\Program Files (x86)\\Steam\\steam.exe',
    'C:\\Program Files\\Steam\\steam.exe',
    'D:\\Steam\\steam.exe',
    'E:\\Steam\\steam.exe'
  ].filter((p): p is string => Boolean(p))

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

function parseLaunchArgs(args: string): string[] {
  const matches: string[] = []
  const regex = /[^\s"']+|"([^"]*)"|'([^']*)'/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(args)) !== null) {
    if (match[1] !== undefined) matches.push(match[1])
    else if (match[2] !== undefined) matches.push(match[2])
    else matches.push(match[0])
  }
  return matches
}

export async function launchDotaViaSteam(
  launchArgs: string | undefined,
  openExternalUrl: (url: string) => Promise<void>
): Promise<{ success: boolean; method?: string; error?: string }> {
  const rawArgs = typeof launchArgs === 'string' ? launchArgs.trim() : ''
  const steamExe = await findSteamExe()

  if (steamExe) {
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(steamExe, ['-applaunch', '570', ...parseLaunchArgs(rawArgs)], {
          detached: true,
          stdio: 'ignore'
        })
        child.once('error', reject)
        child.once('spawn', () => {
          child.unref()
          resolve()
        })
      })
      return { success: true, method: 'steam-exe' }
    } catch (err) {
      console.warn('[DotaService] Failed to launch Dota 2 via steam.exe, falling back to URL protocol:', err)
    }
  }

  try {
    const url = rawArgs ? `steam://run/570//${encodeURIComponent(rawArgs)}/` : 'steam://run/570'
    await openExternalUrl(url)
    return { success: true, method: 'steam-url' }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}
