import type { BugReportSubmitInput } from '../../../shared/ipc/bugReportPayloads.types'
import { computeFingerprint, redactSensitive, validateBugReport, type BugReportResult } from '../../../shared/bugReports'
import { REQUEST_TIMEOUT_MS } from './relayEndpoint'
import { getCapturedErrors } from './reportDiagnostics'
import { readState, writeState, type SentReport } from './reportState'

export const SUBMIT_COOLDOWN_MS = 60_000
export const LOCAL_DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000
const MAX_REMEMBERED_REPORTS = 30

interface SubmitOptions {
  endpoint: string
  stateFile: string
  fetchImpl?: typeof fetch
  now?: () => number
}

export async function submitBugReport(input: BugReportSubmitInput, options: SubmitOptions): Promise<BugReportResult> {
  const now = (options.now ?? Date.now)()
  const doFetch = options.fetchImpl ?? fetch

  if (!options.endpoint) {
    return { ok: false, code: 'not_configured', error: 'Bug reporting is not configured in this build.' }
  }

  const state = readState(options.stateFile)

  const validated = validateBugReport({
    title: input.title,
    description: input.description,
    steps: input.steps ?? '',
    diagnostics: input.diagnostics,
    logs: input.includeLogs ? (input.logs ?? '') : '',
    errors: input.includeLogs ? getCapturedErrors() : '',
    installId: state.installId,
    screenshot: input.screenshot
  })
  if (!validated.ok) return { ok: false, code: 'invalid', error: validated.error }
  const payload = validated.value

  const fingerprint = await computeFingerprint(payload.title, payload.description)

  const previous = state.sent.find((s) => s.fingerprint === fingerprint && now - s.at < LOCAL_DUPLICATE_WINDOW_MS)
  if (previous) {
    return {
      ok: true,
      duplicate: true,
      issueUrl: previous.issueUrl,
      issueNumber: previous.issueNumber,
      error: 'You already sent this report. Thanks, we have it.'
    }
  }

  const wait = SUBMIT_COOLDOWN_MS - (now - state.lastSubmitAt)
  if (wait > 0) {
    return { ok: false, code: 'cooldown', error: `Please wait ${Math.ceil(wait / 1000)}s before sending another report.` }
  }

  let response: Response
  try {
    response = await doFetch(options.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
    return {
      ok: false,
      code: 'network',
      error: timedOut
        ? 'The bug report server did not respond in time. Please try again.'
        : 'Could not reach the bug report server. Check your connection and try again.'
    }
  }

  let body: Partial<BugReportResult> = {}
  try {
    body = (await response.json()) as Partial<BugReportResult>
  } catch {
    // Non-JSON body; fall through to status handling.
  }

  if (response.status === 429) {
    return { ok: false, code: 'rate_limited', error: 'Too many reports from this connection. Please try again later.' }
  }
  if (response.status >= 400 && response.status < 500) {
    return { ok: false, code: 'invalid', error: redactSensitive(body.error ?? 'The report was rejected by the server.') }
  }
  if (!response.ok || !body.ok) {
    return { ok: false, code: 'server', error: 'The bug report server had a problem. Please try again later.' }
  }

  state.lastSubmitAt = now
  const entry: SentReport = {
    fingerprint,
    at: now,
    title: payload.title,
    issueNumber: body.issueNumber,
    issueUrl: body.issueUrl
  }
  const rest = body.issueNumber ? state.sent.filter((s) => s.issueNumber !== body.issueNumber) : state.sent
  state.sent = [entry, ...rest].slice(0, MAX_REMEMBERED_REPORTS)
  writeState(options.stateFile, state)

  return { ok: true, issueUrl: body.issueUrl, issueNumber: body.issueNumber, duplicate: body.duplicate === true }
}
