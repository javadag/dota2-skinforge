import type { BugReportDiagnostics, BugReportComment } from '../bugReports/bugReport.types'

export interface BugScreenshotResult {
  ok: boolean
  canceled?: boolean
  error?: string
  mime?: 'image/png' | 'image/jpeg'
  dataBase64?: string
  sizeBytes?: number
}

export interface BugReportSubmitInput {
  title: string
  description: string
  steps?: string
  logs?: string
  includeLogs: boolean
  diagnostics: BugReportDiagnostics
  screenshot?: { mime: string; dataBase64: string }
}

export interface TrackedBugReportItem {
  issueNumber: number
  issueUrl: string
  title: string
  submittedAt: number
  state: 'open' | 'closed' | 'unknown'
  stateReason?: string | null
  labels: string[]
  updatedAt?: string
  comments: BugReportComment[]
}

export interface BugReportListResult {
  ok: boolean
  reports: TrackedBugReportItem[]
  offline?: boolean
  error?: string
}

export interface BugReportCommentInput {
  issueNumber: number
  message: string
  screenshot?: { mime: string; dataBase64: string }
}

export interface BugReportCommentResult {
  ok: boolean
  comment?: BugReportComment
  error?: string
}

export interface BugReportContextInput {
  activeTab?: string
  dotaFound?: boolean
  modsInstalled?: boolean
}

export interface BugReportContext {
  diagnostics: BugReportDiagnostics
  errors: string
  configured: boolean
}
