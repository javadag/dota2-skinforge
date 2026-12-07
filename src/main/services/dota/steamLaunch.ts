import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { getSteamPathFromRegistryAsync } from './steamDiscovery'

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
