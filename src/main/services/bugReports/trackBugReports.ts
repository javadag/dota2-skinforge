import type {
  TrackedBugReportItem,
  BugReportListResult,
  BugReportCommentInput,
  BugReportCommentResult
} from '../../../shared/ipc/bugReportPayloads.types'
import { redactSensitive, validateBugReportComment, type BugReportComment, type BugReportIssueStatus } from '../../../shared/bugReports'
import { baseEndpoint, REQUEST_TIMEOUT_MS } from './relayEndpoint'
import { readState, type SentReport } from './reportState'

function resolveIssueNumber(entry: SentReport): number | null {
  if (typeof entry.issueNumber === 'number' && entry.issueNumber > 0) return entry.issueNumber
  const match = entry.issueUrl?.match(/\/issues\/(\d+)$/)
  return match ? Number(match[1]) : null
}

export async function listBugReports(options: {
  endpoint: string
  stateFile: string
  fetchImpl?: typeof fetch
}): Promise<BugReportListResult> {
  const state = readState(options.stateFile)
  const local = state.sent
    .map((entry) => {
      const num = resolveIssueNumber(entry)
      if (!num || !entry.issueUrl) return null
      return { entry, num }
    })
    .filter((item): item is { entry: SentReport; num: number } => item !== null)
    .slice(0, 20)

  if (local.length === 0) return { ok: true, reports: [] }

  const fallback = (): TrackedBugReportItem[] =>
    local.map(({ entry, num }) => ({
      issueNumber: num,
      issueUrl: entry.issueUrl!,
      title: entry.title ?? `Issue #${num}`,
      submittedAt: entry.at,
      state: 'unknown',
      labels: [],
      comments: []
    }))

  if (!options.endpoint) {
    return { ok: true, reports: fallback(), offline: true }
  }

  const doFetch = options.fetchImpl ?? fetch
  const numbers = local.map((l) => l.num).join(',')
  try {
    const res = await doFetch(`${baseEndpoint(options.endpoint)}/issues?numbers=${numbers}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    if (!res.ok) return { ok: true, reports: fallback(), offline: true }
    const data = (await res.json()) as { ok?: boolean; issues?: BugReportIssueStatus[] }
    const byNum = new Map<number, BugReportIssueStatus>((data.issues ?? []).map((i) => [i.issueNumber, i]))

    const reports: TrackedBugReportItem[] = local.map(({ entry, num }) => {
      const live = byNum.get(num)
      if (!live) {
        return {
          issueNumber: num,
          issueUrl: entry.issueUrl!,
          title: entry.title ?? `Issue #${num}`,
          submittedAt: entry.at,
          state: 'unknown',
          labels: [],
          comments: []
        }
      }
      return {
        issueNumber: live.issueNumber,
        issueUrl: live.issueUrl,
        title: live.title,
        submittedAt: entry.at,
        state: live.state,
        stateReason: live.stateReason,
        labels: live.labels,
        updatedAt: live.updatedAt,
        comments: live.comments
      }
    })
    return { ok: true, reports }
  } catch {
    return { ok: true, reports: fallback(), offline: true }
  }
}

export async function commentOnBugReport(
  input: BugReportCommentInput,
  options: { endpoint: string; stateFile: string; fetchImpl?: typeof fetch }
): Promise<BugReportCommentResult> {
  if (!options.endpoint) {
    return { ok: false, error: 'Bug reporting is not configured in this build.' }
  }
  if (!Number.isInteger(input.issueNumber) || input.issueNumber <= 0) {
    return { ok: false, error: 'Invalid issue number.' }
  }

  const state = readState(options.stateFile)
  const validated = validateBugReportComment({
    message: input.message,
    installId: state.installId,
    screenshot: input.screenshot
  })
  if (!validated.ok) return { ok: false, error: validated.error }

  const doFetch = options.fetchImpl ?? fetch
  let res: Response
  try {
    res = await doFetch(`${baseEndpoint(options.endpoint)}/issues/${input.issueNumber}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(validated.value),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
    return {
      ok: false,
      error: timedOut
        ? 'The bug report server did not respond in time. Please try again.'
        : 'Could not reach the bug report server. Check your connection and try again.'
    }
  }

  let body: { ok?: boolean; comment?: BugReportComment; error?: string } = {}
  try {
    body = (await res.json()) as { ok?: boolean; comment?: BugReportComment; error?: string }
  } catch {
    // Non-JSON response
  }

  if (res.status === 429) {
    return { ok: false, error: 'Too many updates from this connection. Please try again later.' }
  }
  if (!res.ok || !body.ok || !body.comment) {
    return { ok: false, error: redactSensitive(body.error ?? 'Could not post your update right now.') }
  }
  return { ok: true, comment: body.comment }
}
