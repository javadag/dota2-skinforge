import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'

export interface SentReport {
  fingerprint: string
  at: number
  title?: string
  issueNumber?: number
  issueUrl?: string
}

interface BugReportState {
  installId: string
  lastSubmitAt: number
  sent: SentReport[]
}

export function readState(file: string): BugReportState {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<BugReportState>
    return {
      installId: typeof parsed.installId === 'string' && parsed.installId ? parsed.installId : randomUUID(),
      lastSubmitAt: typeof parsed.lastSubmitAt === 'number' ? parsed.lastSubmitAt : 0,
      sent: Array.isArray(parsed.sent) ? parsed.sent.filter((s): s is SentReport => !!s && typeof s.fingerprint === 'string') : []
    }
  } catch {
    return { installId: randomUUID(), lastSubmitAt: 0, sent: [] }
  }
}

export function writeState(file: string, state: BugReportState): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf-8')
  } catch {
    // Losing local state only weakens client-side guards; the relay still enforces limits.
  }
}

export function getInstallId(stateFile: string): string {
  const state = readState(stateFile)
  if (!fs.existsSync(stateFile)) writeState(stateFile, state)
  return state.installId
}
