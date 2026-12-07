import type { BugReportDiagnostics, ValidationResult, BugReportScreenshot, CommentValidationResult } from './bugReport.types'

export const BUG_REPORT_LIMITS = {
  titleMin: 5,
  titleMax: 120,
  descriptionMin: 10,
  descriptionMax: 4000,
  stepsMax: 3000,
  commentMin: 3,
  commentMax: 2000,
  logsMaxLines: 200,
  logsMaxChars: 20000,
  errorsMaxChars: 8000,
  screenshotMaxBytes: 3 * 1024 * 1024,
  diagnosticValueMax: 200
} as const

export const INSTALL_ID_REGEX = /^[A-Za-z0-9-]{8,64}$/

/** Strip data that identifies the user or grants access, before anything leaves the machine. */
export function redactSensitive(text: string): string {
  return text
    .replace(/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/g, '<token>')
    .replace(/\b(Bearer|token|apikey|api_key|secret|password)(\s*[:=]\s*|\s+)[A-Za-z0-9._~+/=-]{12,}/gi, '$1$2<redacted>')
    .replace(/([A-Za-z]:\\Users\\)[^\\/\s"'<>|:*?]+/gi, '$1<user>')
    .replace(/\/(Users|home)\/[^/\s"'<>]+/g, '/$1/<user>')
    .replace(/\b7656119\d{10}\b/g, '<steamid>')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>')
}

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function cleanText(value: unknown, max: number): string {
  // Drop control characters except tab/newline, normalise newlines, then redact.
  return redactSensitive(
    clip(value, max)
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  ).trim()
}

function cleanDiagnostics(raw: unknown): BugReportDiagnostics {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const s = (k: string) => cleanText(d[k], BUG_REPORT_LIMITS.diagnosticValueMax).replace(/\n/g, ' ') || 'unknown'
  const out: BugReportDiagnostics = {
    appName: s('appName'),
    appVersion: s('appVersion'),
    packaged: d.packaged === true,
    platform: s('platform'),
    osRelease: s('osRelease'),
    arch: s('arch'),
    electron: s('electron'),
    chrome: s('chrome'),
    node: s('node'),
    locale: s('locale'),
    totalMemoryMB: Number.isFinite(d.totalMemoryMB) ? Math.max(0, Math.round(d.totalMemoryMB as number)) : 0
  }
  if (typeof d.activeTab === 'string') out.activeTab = s('activeTab')
  if (typeof d.dotaFound === 'boolean') out.dotaFound = d.dotaFound
  if (typeof d.modsInstalled === 'boolean') out.modsInstalled = d.modsInstalled
  return out
}

/** Validate and sanitise an untrusted payload. Used by the client before sending and by the Worker on receipt. */
export function validateBugReport(input: unknown): ValidationResult {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid report.' }
  const raw = input as Record<string, unknown>
  const L = BUG_REPORT_LIMITS

  const title = cleanText(raw.title, L.titleMax).replace(/\n+/g, ' ')
  if (title.length < L.titleMin) return { ok: false, error: `Title must be at least ${L.titleMin} characters.` }

  const description = cleanText(raw.description, L.descriptionMax)
  if (description.length < L.descriptionMin) {
    return { ok: false, error: `Please describe the problem (at least ${L.descriptionMin} characters).` }
  }

  const installId = clip(raw.installId, 64)
  if (!INSTALL_ID_REGEX.test(installId)) return { ok: false, error: 'Invalid installation id.' }

  const logLines = cleanText(raw.logs, L.logsMaxChars).split('\n').slice(-L.logsMaxLines).join('\n')

  let screenshot: BugReportScreenshot | undefined
  if (raw.screenshot !== undefined && raw.screenshot !== null) {
    const s = raw.screenshot as Record<string, unknown>
    const mime = s.mime
    const data = typeof s.dataBase64 === 'string' ? s.dataBase64 : ''
    if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
      return { ok: false, error: 'Unsupported screenshot format.' }
    }
    if (!/^[A-Za-z0-9+/]+=*$/.test(data) || Math.floor((data.length * 3) / 4) > L.screenshotMaxBytes) {
      return { ok: false, error: 'Screenshot is invalid or too large.' }
    }
    screenshot = { mime, dataBase64: data }
  }

  return {
    ok: true,
    value: {
      title,
      description,
      steps: cleanText(raw.steps, L.stepsMax),
      diagnostics: cleanDiagnostics(raw.diagnostics),
      logs: logLines,
      errors: cleanText(raw.errors, L.errorsMaxChars),
      installId,
      screenshot
    }
  }
}

/** Validate and sanitise a follow-up comment payload. */
export function validateBugReportComment(input: unknown): CommentValidationResult {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid comment.' }
  const raw = input as Record<string, unknown>
  const L = BUG_REPORT_LIMITS

  const message = cleanText(raw.message, L.commentMax)
  if (message.length < L.commentMin) {
    return { ok: false, error: `Message must be at least ${L.commentMin} characters.` }
  }

  const installId = clip(raw.installId, 64)
  if (!INSTALL_ID_REGEX.test(installId)) return { ok: false, error: 'Invalid installation id.' }

  let screenshot: BugReportScreenshot | undefined
  if (raw.screenshot !== undefined && raw.screenshot !== null) {
    const s = raw.screenshot as Record<string, unknown>
    const mime = s.mime
    const data = typeof s.dataBase64 === 'string' ? s.dataBase64 : ''
    if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
      return { ok: false, error: 'Unsupported screenshot format.' }
    }
    if (!/^[A-Za-z0-9+/]+=*$/.test(data) || Math.floor((data.length * 3) / 4) > L.screenshotMaxBytes) {
      return { ok: false, error: 'Screenshot is invalid or too large.' }
    }
    screenshot = { mime, dataBase64: data }
  }

  return { ok: true, value: { message, installId, screenshot } }
}
