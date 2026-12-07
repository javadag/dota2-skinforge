import { execSync } from 'child_process'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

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
