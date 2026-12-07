export type {
  ScreenshotMime,
  BugReportDiagnostics,
  BugReportScreenshot,
  BugReportPayload,
  BugReportResult,
  ValidationResult,
  BugReportComment,
  BugReportIssueStatus,
  BugReportCommentPayload,
  CommentValidationResult
} from './bugReport.types'
export {
  BUG_REPORT_LABELS,
  IN_APP_FOLLOWUP_FOOTER,
  computeFingerprint,
  buildIssueTitle,
  buildIssueBody,
  buildCommentBody
} from './formatting'

export { BUG_REPORT_LIMITS, INSTALL_ID_REGEX, redactSensitive, validateBugReport, validateBugReportComment } from './validation'
