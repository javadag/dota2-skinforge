import os from 'os'
import type { BugReportDiagnostics } from '../../../shared/bugReports'

const MAX_ERROR_ENTRIES = 50

const errorBuffer: string[] = []
let captureInstalled = false

function pushError(kind: string, detail: unknown): void {
  const text =
    detail instanceof Error
      ? `${detail.name}: ${detail.message}\n${detail.stack ?? ''}`
      : typeof detail === 'string'
        ? detail
        : safeStringify(detail)
  errorBuffer.push(`[${new Date().toISOString()}] ${kind}: ${text}`)
  if (errorBuffer.length > MAX_ERROR_ENTRIES) errorBuffer.shift()
}

function safeStringify(value: unknown): string {
  try {
    return typeof value === 'string' ? value : JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/** Hook console.error/warn and process-level failures. Safe to call more than once. */
export function installMainErrorCapture(): void {
  if (captureInstalled) return
  captureInstalled = true
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      pushError(`console.${level}`, args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack ?? ''}` : safeStringify(a))).join(' '))
      original(...args)
    }
  }
  process.on('uncaughtExceptionMonitor', (err) => pushError('uncaughtException', err))
  process.on('unhandledRejection', (reason) => pushError('unhandledRejection', reason))
}

export function getCapturedErrors(): string {
  return errorBuffer.join('\n')
}

// ---------------------------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------------------------

export interface DiagnosticsInput {
  appName: string
  appVersion: string
  packaged: boolean
  locale: string
  activeTab?: string
  dotaFound?: boolean
  modsInstalled?: boolean
}

export function collectDiagnostics(input: DiagnosticsInput): BugReportDiagnostics {
  return {
    appName: input.appName,
    appVersion: input.appVersion,
    packaged: input.packaged,
    platform: os.platform(),
    osRelease: os.release(),
    arch: os.arch(),
    electron: process.versions.electron ?? 'n/a',
    chrome: process.versions.chrome ?? 'n/a',
    node: process.versions.node,
    locale: input.locale,
    totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024)),
    activeTab: input.activeTab,
    dotaFound: input.dotaFound,
    modsInstalled: input.modsInstalled
  }
}
