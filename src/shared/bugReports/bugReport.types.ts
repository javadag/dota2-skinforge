/** Bug-report data shared by the desktop app and the relay Worker. */
export type ScreenshotMime = 'image/png' | 'image/jpeg' | 'image/webp'

export interface BugReportDiagnostics {
  appName: string
  appVersion: string
  packaged: boolean
  platform: string
  osRelease: string
  arch: string
  electron: string
  chrome: string
  node: string
  locale: string
  totalMemoryMB: number
  activeTab?: string
  dotaFound?: boolean
  modsInstalled?: boolean
}

export interface BugReportScreenshot {
  mime: ScreenshotMime
  /** Base64 without a data-URL prefix. */
  dataBase64: string
}

export interface BugReportPayload {
  title: string
  description: string
  steps: string
  diagnostics: BugReportDiagnostics
  logs: string
  errors: string
  installId: string
  screenshot?: BugReportScreenshot
}

export interface BugReportResult {
  ok: boolean
  issueUrl?: string
  issueNumber?: number
  /** True when an identical report already exists; no new issue was created. */
  duplicate?: boolean
  error?: string
  code?: 'not_configured' | 'invalid' | 'cooldown' | 'rate_limited' | 'network' | 'server'
}

export type ValidationResult = { ok: true; value: BugReportPayload } | { ok: false; error: string }

export interface BugReportComment {
  id: number
  author: string
  fromReporter: boolean
  body: string
  createdAt: string
}

export interface BugReportIssueStatus {
  issueNumber: number
  issueUrl: string
  title: string
  state: 'open' | 'closed'
  stateReason?: string | null
  labels: string[]
  updatedAt: string
  comments: BugReportComment[]
}

export interface BugReportCommentPayload {
  message: string
  installId: string
  screenshot?: BugReportScreenshot
}

export type CommentValidationResult = { ok: true; value: BugReportCommentPayload } | { ok: false; error: string }
