import type { BugReportPayload } from './bugReport.types'

export const IN_APP_FOLLOWUP_FOOTER = '_Follow-up from the in-app bug reporter._'

export const BUG_REPORT_LABELS = ['bug', 'user-reported'] as const

/** Stable hash of the report's identity, used for duplicate detection (client cache + Worker KV). */
export async function computeFingerprint(title: string, description: string): Promise<string> {
  const normalise = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const text = `${normalise(title)}|${normalise(description).slice(0, 500)}`
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32)
}

/** Defuse @mentions and cross-references so a report cannot ping users or link other issues. */
function defuse(text: string): string {
  return text.replace(/@(?=[A-Za-z0-9])/g, '@\u200b').replace(/(^|[\s(])#(?=\d)/g, '$1#\u200b')
}

/** Fence long enough that the content can never close it early. */
function fenced(content: string, lang = ''): string {
  const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map((m) => m.length))
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `${fence}${lang}\n${content}\n${fence}`
}

export function buildIssueTitle(title: string): string {
  return `[Bug] ${defuse(title)}`.slice(0, 140)
}

export function buildIssueBody(payload: BugReportPayload, screenshotUrl?: string): string {
  const d = payload.diagnostics
  const section = (heading: string, body: string) => `### ${heading}\n\n${body}\n`
  const parts: string[] = [
    section('Description', defuse(payload.description)),
    section('Steps to reproduce', payload.steps ? defuse(payload.steps) : '_Not provided._')
  ]

  parts.push(
    section(
      'Environment',
      [
        `| | |`,
        `|---|---|`,
        `| App | ${d.appName} ${d.appVersion}${d.packaged ? '' : ' (dev build)'} |`,
        `| OS | ${d.platform} ${d.osRelease} (${d.arch}) |`,
        `| Electron / Chrome / Node | ${d.electron} / ${d.chrome} / ${d.node} |`,
        `| Locale | ${d.locale} |`,
        `| Memory | ${d.totalMemoryMB} MB |`,
        d.activeTab ? `| Active tab | ${d.activeTab} |` : '',
        d.dotaFound !== undefined ? `| Dota 2 found | ${d.dotaFound ? 'yes' : 'no'} |` : '',
        d.modsInstalled !== undefined ? `| Mods installed | ${d.modsInstalled ? 'yes' : 'no'} |` : ''
      ]
        .filter(Boolean)
        .join('\n')
    )
  )

  if (screenshotUrl) parts.push(section('Screenshot', `![screenshot](${screenshotUrl})`))
  if (payload.errors) parts.push(section('Error details', fenced(payload.errors)))
  if (payload.logs) {
    parts.push(`<details>\n<summary>Recent app logs</summary>\n\n${fenced(payload.logs)}\n\n</details>\n`)
  }
  parts.push('---\n_Submitted from the in-app bug reporter._')
  return parts.join('\n')
}

export function buildCommentBody(message: string, screenshotUrl?: string): string {
  const parts = [defuse(message)]
  if (screenshotUrl) parts.push(`![screenshot](${screenshotUrl})`)
  parts.push(`---\n${IN_APP_FOLLOWUP_FOOTER}`)
  return parts.join('\n\n')
}
