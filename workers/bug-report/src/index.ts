/**
 * SkinForge bug-report relay (Cloudflare Worker)
 *
 * The desktop app POSTs a sanitised report here; this Worker owns the GitHub token and creates the
 * issue. The token exists only as a Worker secret, never in the app, the repo or any response.
 *
 * Request pipeline: method/size -> rate limit -> validate -> duplicate check -> screenshot upload -> create issue.
 */

import {
  BUG_REPORT_LABELS,
  INSTALL_ID_REGEX,
  buildIssueBody,
  buildIssueTitle,
  computeFingerprint,
  validateBugReport
} from '../../../src/shared/bugReports'
import { githubHeaders } from './githubHeaders'
import { handleGetIssues } from './listIssues'
import { handlePostComment } from './postComment'
import { json, LIMITS, type Deps, type Env } from './relayConfig'
import { addIssueOwner, consumeRateLimitQuota } from './reportOwnership'
import { storeReportScreenshot } from './reportScreenshots'

export { LIMITS, type Deps, type Env, type KVLike, type R2Like } from './relayConfig'

interface Stored {
  url: string
  number: number
}

export async function handleRequest(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const doFetch = deps.fetchImpl ?? fetch
  const now = (deps.now ?? Date.now)()
  const url = new URL(request.url)

  if (request.method === 'GET' && url.pathname === '/issues') {
    return handleGetIssues(url, env, doFetch)
  }

  const commentMatch = url.pathname.match(/^\/issues\/(\d+)\/comments$/)
  if (request.method === 'POST' && commentMatch) {
    return handlePostComment(request, Number(commentMatch[1]), env, doFetch, now)
  }

  if (request.method !== 'POST') return json({ ok: false, code: 'invalid', error: 'Method not allowed.' }, 405)
  if (!(request.headers.get('Content-Type') ?? '').includes('application/json')) {
    return json({ ok: false, code: 'invalid', error: 'Expected application/json.' }, 415)
  }
  const declared = Number(request.headers.get('Content-Length') ?? '0')
  if (declared > LIMITS.maxBodyBytes) return json({ ok: false, code: 'invalid', error: 'Report is too large.' }, 413)

  const raw = await request.text()
  if (raw.length > LIMITS.maxBodyBytes) return json({ ok: false, code: 'invalid', error: 'Report is too large.' }, 413)

  let input: unknown
  try {
    input = JSON.parse(raw)
  } catch {
    return json({ ok: false, code: 'invalid', error: 'Malformed JSON.' }, 400)
  }

  // Cheap checks first: the install id is validated again below, but the limiter needs a safe key.
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  const rawInstall = String((input as { installId?: unknown } | null)?.installId ?? '').slice(0, 64)
  const installKey = INSTALL_ID_REGEX.test(rawInstall) ? rawInstall : 'invalid'
  const hourBucket = Math.floor(now / 3_600_000)
  const dayBucket = Math.floor(now / 86_400_000)
  if (
    (await consumeRateLimitQuota(env.STATE, `rl:ip:${ip}:${hourBucket}`, LIMITS.perIpPerHour, 3_700)) ||
    (await consumeRateLimitQuota(env.STATE, `rl:id:${installKey}:${dayBucket}`, LIMITS.perInstallPerDay, 90_000))
  ) {
    return json({ ok: false, code: 'rate_limited', error: 'Too many reports. Please try again later.' }, 429)
  }

  const validated = validateBugReport(input)
  if (!validated.ok) return json({ ok: false, code: 'invalid', error: validated.error }, 400)
  const report = validated.value

  const fingerprint = await computeFingerprint(report.title, report.description)
  const known = await env.STATE.get(`fp:${fingerprint}`)
  if (known) {
    try {
      const existing = JSON.parse(known) as Stored
      if (existing && typeof existing.url === 'string' && typeof existing.number === 'number') {
        await addIssueOwner(env.STATE, existing.number, report.installId)
        return json({ ok: true, duplicate: true, issueUrl: existing.url, issueNumber: existing.number })
      }
    } catch {
      // Ignore corrupt fingerprint record and fall through to create a fresh issue.
    }
  }

  const screenshotUrl = await storeReportScreenshot(env, report.screenshot, `${fingerprint}-${now}`)
  if (screenshotUrl === null) return json({ ok: false, code: 'invalid', error: 'Screenshot is not a valid image.' }, 400)

  const res = await doFetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
    method: 'POST',
    headers: githubHeaders(env.GITHUB_TOKEN),
    body: JSON.stringify({
      title: buildIssueTitle(report.title),
      body: buildIssueBody(report, screenshotUrl),
      labels: [...BUG_REPORT_LABELS]
    })
  })

  if (!res.ok) {
    // Log status only; never echo GitHub's response body or any credential to the client.
    console.error(`GitHub issue creation failed: ${res.status}`)
    return json({ ok: false, code: 'server', error: 'Could not create the issue right now.' }, 502)
  }

  const issue = (await res.json()) as { html_url: string; number: number }
  await env.STATE.put(`fp:${fingerprint}`, JSON.stringify({ url: issue.html_url, number: issue.number } satisfies Stored), {
    expirationTtl: LIMITS.duplicateTtlSeconds
  })
  await addIssueOwner(env.STATE, issue.number, report.installId)
  return json({ ok: true, issueUrl: issue.html_url, issueNumber: issue.number }, 201)
}

export default {
  fetch: (request: Request, env: Env) => handleRequest(request, env)
}
