import type { BrowserWindow } from 'electron'
import { IPC_CHANNELS } from '../../../shared/ipc/channels'
import type { PipelineStatus } from '../../../shared/ipc/payloads.types'
import { readStoredSettings, storedModFolder } from '../app/settingsService'
import { resolveDotaPathAsync } from './dotaService'
import { isDotaRunningAsync } from './dotaProcess'
import { checkStatusAsync } from '../pipeline/pipelineStatus'

const POLL_INTERVAL_MS = 4000

let timer: ReturnType<typeof setInterval> | null = null
let lastRunning: boolean | null = null
let polling = false

export function createStatusWatcher(getMainWindow: () => BrowserWindow | null) {
  const checkNow = async (forceEmit = false): Promise<PipelineStatus | null> => {
    if (polling) return null
    const win = getMainWindow()
    if (!win || win.isDestroyed() || win.isMinimized() || !win.isVisible()) return null

    polling = true
    try {
      const running = await isDotaRunningAsync()
      if (!forceEmit && lastRunning !== null && running === lastRunning) return null
      lastRunning = running

      const savedPath = readStoredSettings().dotaPath
      const dotaPath = await resolveDotaPathAsync(savedPath)
      const status = await checkStatusAsync(dotaPath, storedModFolder())
      const currentWin = getMainWindow()
      if (currentWin && !currentWin.isDestroyed()) {
        currentWin.webContents.send(IPC_CHANNELS.modsStatusChanged, status)
      }
      return status
    } catch {
      return null
    } finally {
      polling = false
    }
  }

  return {
    start() {
      if (timer) return
      timer = setInterval(() => {
        void checkNow(false)
      }, POLL_INTERVAL_MS)
      timer.unref?.()
    },
    checkOnFocus() {
      void checkNow(false)
    },
    stop() {
      if (timer) {
        clearInterval(timer)
        timer = null
      }
      lastRunning = null
    }
  }
}
