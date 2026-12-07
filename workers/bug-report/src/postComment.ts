import {
  INSTALL_ID_REGEX,
  buildCommentBody,
  validateBugReportComment,
  type BugReportComment,
  type BugReportIssueStatus
} from '../../../src/shared/bugReports'
import { githubHeaders } from './githubHeaders'
import type { GitHubCommentApi } from './listIssues'
import { json, LIMITS, type Env } from './relayConfig'
import { consumeRateLimitQuota, isIssueOwner } from './reportOwnership'
import { storeReportScreenshot } from './reportScreenshots'

export async function handlePostComment(
  request: Request,
  issueNumber: number,
  env: Env,
  doFetch: typeof fetch,
  now: number
): Promise<Response> {
  if (!(request.headers.get('Content-Type') ?? '').includes('application/json')) {
    return json({ ok: false, code: 'invalid', error: 'Expected application/json.' }, 415)
  }
  const declared = Number(request.headers.get('Content-Length') ?? '0')
  if (declared > LIMITS.maxBodyBytes) return json({ ok: false, code: 'invalid', error: 'Update is too large.' }, 413)

  const raw = await request.text()
  if (raw.length > LIMITS.maxBodyBytes) return json({ ok: false, code: 'invalid', error: 'Update is too large.' }, 413)

  let input: unknown
  try {
    input = JSON.parse(raw)
  } catch {
    return json({ ok: false, code: 'invalid', error: 'Malformed JSON.' }, 400)
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  const rawInstall = String((input as { installId?: unknown } | null)?.installId ?? '').slice(0, 64)
  const installKey = INSTALL_ID_REGEX.test(rawInstall) ? rawInstall : 'invalid'
  const hourBucket = Math.floor(now / 3_600_000)
  const dayBucket = Math.floor(now / 86_400_000)
  if (
    (await consumeRateLimitQuota(env.STATE, `rl:comment:ip:${ip}:${hourBucket}`, LIMITS.perIpPerHour * 2, 3_700)) ||
    (await consumeRateLimitQuota(env.STATE, `rl:comment:id:${installKey}:${dayBucket}`, LIMITS.perInstallPerDay * 2, 90_000))
  ) {
    return json({ ok: false, code: 'rate_limited', error: 'Too many updates. Please try again later.' }, 429)
  }

  const validated = validateBugReportComment(input)
  if (!validated.ok) return json({ ok: false, code: 'invalid', error: validated.error }, 400)
  const comment = validated.value

  const allowed = await isIssueOwner(env.STATE, issueNumber, comment.installId)
  if (!allowed) {
    return json({ ok: false, code: 'invalid', error: 'Only the original reporter can add an update from the app.' }, 403)
  }

  const screenshotUrl = await storeReportScreenshot(env, comment.screenshot, `comment-${issueNumber}-${now}`)
  if (screenshotUrl === null) return json({ ok: false, code: 'invalid', error: 'Screenshot is not a valid image.' }, 400)

  const res = await doFetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues/${issueNumber}/comments`, {
    method: 'POST',
    headers: githubHeaders(env.GITHUB_TOKEN),
    body: JSON.stringify({ body: buildCommentBody(comment.message, screenshotUrl) })
  })

  if (!res.ok) {
    console.error(`GitHub comment creation failed: ${res.status}`)
    return json({ ok: false, code: 'server', error: 'Could not post your update right now.' }, 502)
  }

  const created = (await res.json()) as GitHubCommentApi
  const createdComment: BugReportComment = {
    id: created.id,
    author: 'You',
    fromReporter: true,
    body: comment.message,
    createdAt: created.created_at
  }

  // Update cached issue if present so the user sees their reply immediately.
  const cacheKey = `cache:issue:${issueNumber}`
  const cachedRaw = await env.STATE.get(cacheKey)
  if (cachedRaw) {
    try {
      const cached = JSON.parse(cachedRaw) as BugReportIssueStatus
      cached.comments = [...cached.comments, createdComment]
      cached.updatedAt = created.created_at
      await env.STATE.put(cacheKey, JSON.stringify(cached), { expirationTtl: LIMITS.issueCacheTtlSeconds })
    } catch {
      // Ignore cache update failure
    }
  }

  return json({ ok: true, comment: createdComment }, 201)
}
