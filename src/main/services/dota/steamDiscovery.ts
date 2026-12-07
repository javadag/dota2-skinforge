import { execFile, execSync } from 'child_process'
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
