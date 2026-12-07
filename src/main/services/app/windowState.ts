import { app, type BrowserWindow, screen } from 'electron'
import fs from 'fs'
import path from 'path'

export interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  isMaximized: boolean
}

const DEFAULT_STATE: WindowState = { width: 1340, height: 900, isMaximized: false }
const MIN_WIDTH = 1100
const MIN_HEIGHT = 700

function getStateFilePath(): string {
  return path.join(app.getPath('userData'), 'window_state.json')
}

function isPositionVisible(x: number, y: number, width: number, height: number): boolean {
  const displays = screen.getAllDisplays()
  return displays.some(({ workArea }) => {
    const overlapX = Math.max(0, Math.min(x + width, workArea.x + workArea.width) - Math.max(x, workArea.x))
    const overlapY = Math.max(0, Math.min(y + height, workArea.y + workArea.height) - Math.max(y, workArea.y))
    return overlapX >= 100 && overlapY >= 100
  })
}

export function loadWindowState(): WindowState {
  try {
    const raw = JSON.parse(fs.readFileSync(getStateFilePath(), 'utf8')) as Partial<WindowState>
    const width = typeof raw.width === 'number' && raw.width >= MIN_WIDTH ? Math.round(raw.width) : DEFAULT_STATE.width
    const height = typeof raw.height === 'number' && raw.height >= MIN_HEIGHT ? Math.round(raw.height) : DEFAULT_STATE.height
    const isMaximized = Boolean(raw.isMaximized)
    if (typeof raw.x === 'number' && typeof raw.y === 'number' && isPositionVisible(raw.x, raw.y, width, height)) {
      return { width, height, x: Math.round(raw.x), y: Math.round(raw.y), isMaximized }
    }
    return { width, height, isMaximized }
  } catch {
    return { ...DEFAULT_STATE }
  }
}

function saveWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  try {
    const isMaximized = win.isMaximized()
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds()
    const next: WindowState = {
      width: Math.max(MIN_WIDTH, bounds.width),
      height: Math.max(MIN_HEIGHT, bounds.height),
      x: bounds.x,
      y: bounds.y,
      isMaximized
    }
    fs.mkdirSync(path.dirname(getStateFilePath()), { recursive: true })
    fs.writeFileSync(getStateFilePath(), JSON.stringify(next, null, 2), 'utf8')
  } catch {
    // Ignore disk write failures for non-critical window geometry
  }
}

export function trackWindowState(win: BrowserWindow): void {
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      saveWindowState(win)
    }, 300)
  }

  win.on('resize', scheduleSave)
  win.on('move', scheduleSave)
  win.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    saveWindowState(win)
  })
}
