import { IN_APP_FOLLOWUP_FOOTER, type BugReportComment, type BugReportIssueStatus } from '../../../src/shared/bugReports'
import { githubHeaders } from './githubHeaders'
import { json, LIMITS, type Env } from './relayConfig'

interface GitHubIssueApi {
  number: number
  html_url: string
  title: string
  state: 'open' | 'closed'
  state_reason?: string | null
  labels?: Array<{ name?: string }>
  updated_at: string
}

export interface GitHubCommentApi {
  id: number
  user?: { login?: string } | null
  body?: string | null
  created_at: string
}

function stripFollowupFooter(body: string): { text: string; fromReporter: boolean } {
  const idx = body.lastIndexOf(IN_APP_FOLLOWUP_FOOTER)
  if (idx === -1) return { text: body.trim(), fromReporter: false }
  const cleaned = body
    .slice(0, idx)
    .replace(/\n*---\s*$/, '')
    .trim()
  return { text: cleaned, fromReporter: true }
}

async function fetchIssueStatus(issueNumber: number, env: Env, doFetch: typeof fetch): Promise<BugReportIssueStatus | null> {
  const cacheKey = `cache:issue:${issueNumber}`
  const cached = await env.STATE.get(cacheKey)
  if (cached) {
    try {
      return JSON.parse(cached) as BugReportIssueStatus
    } catch {
      // Cache corrupt; fall through to fetch
    }
  }

  const headers = githubHeaders(env.GITHUB_TOKEN)
  const issueRes = await doFetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues/${issueNumber}`, { headers })
  if (!issueRes.ok) return null
  const issue = (await issueRes.json()) as GitHubIssueApi

  let comments: BugReportComment[] = []
  const commentsRes = await doFetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/issues/${issueNumber}/comments?per_page=${LIMITS.maxCommentsPerIssue}`,
    { headers }
  )
  if (commentsRes.ok) {
    const rawComments = (await commentsRes.json()) as GitHubCommentApi[]
    comments = rawComments.map((c) => {
      const parsed = stripFollowupFooter(c.body ?? '')
      return {
        id: c.id,
        author: parsed.fromReporter ? 'You' : (c.user?.login ?? 'Maintainer'),
        fromReporter: parsed.fromReporter,
        body: parsed.text,
        createdAt: c.created_at
      }
    })
  }

  const status: BugReportIssueStatus = {
    issueNumber: issue.number,
    issueUrl: issue.html_url,
    title: issue.title,
    state: issue.state === 'closed' ? 'closed' : 'open',
    stateReason: issue.state_reason ?? null,
    labels: (issue.labels ?? []).map((l) => l.name ?? '').filter(Boolean),
    updatedAt: issue.updated_at,
    comments
  }

  await env.STATE.put(cacheKey, JSON.stringify(status), { expirationTtl: LIMITS.issueCacheTtlSeconds })
  return status
}

export async function handleGetIssues(url: URL, env: Env, doFetch: typeof fetch): Promise<Response> {
  const rawNumbers = (url.searchParams.get('numbers') ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
  const unique = Array.from(new Set(rawNumbers)).slice(0, LIMITS.maxIssuesPerQuery)
  if (unique.length === 0) return json({ ok: true, issues: [] })

  const results = await Promise.all(unique.map((n) => fetchIssueStatus(n, env, doFetch)))
  const issues = results.filter((item): item is BugReportIssueStatus => item !== null)
  return json({ ok: true, issues })
}
