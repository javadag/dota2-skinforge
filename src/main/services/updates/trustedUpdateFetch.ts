import { APP_CONFIG } from '../../../shared/constants/appConfig'

const MAX_REDIRECTS = 5
const REQUEST_TIMEOUT_MS = 12_000

function isLoopbackHttp(parsed: URL): boolean {
  return (
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1' || parsed.hostname === '[::1]')
  )
}

export function isTrustedRemoteUrl(urlStr: string, requireGitHubHost: boolean, allowLoopbackHttp = false): boolean {
  try {
    const parsed = new URL(urlStr)
    if (allowLoopbackHttp && isLoopbackHttp(parsed)) return true
    if (parsed.protocol !== 'https:') return false
    if (!requireGitHubHost) return true
    const host = parsed.hostname.toLowerCase()
    if (host === 'github.com') {
      return parsed.pathname.toLowerCase().startsWith(`/${APP_CONFIG.githubRepo.toLowerCase()}/releases/download/`)
    }
    return host.endsWith('.githubusercontent.com')
  } catch {
    return false
  }
}

export async function fetchWithVerifiedRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  requireGitHubInitialHost: boolean,
  allowLoopbackHttp = false
): Promise<Response> {
  let currentUrl = initialUrl
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    if (!isTrustedRemoteUrl(currentUrl, requireGitHubInitialHost && redirectCount === 0, allowLoopbackHttp)) {
      throw new Error(
        requireGitHubInitialHost && redirectCount === 0
          ? 'Security violation: untrusted update download URL.'
          : 'Refused non-HTTPS redirect.'
      )
    }

    const res = await fetch(currentUrl, {
      headers,
      redirect: 'manual',
      signal
    })

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      if (!location) throw new Error(`Redirect missing Location header (HTTP ${res.status})`)
      currentUrl = new URL(location, currentUrl).toString()
      continue
    }

    return res
  }
  throw new Error('Too many redirects.')
}

export async function fetchGitHubText(targetUrl: string, headers: Record<string, string>, notFoundMessage: string): Promise<string> {
  const res = await fetchWithVerifiedRedirects(targetUrl, headers, AbortSignal.timeout(REQUEST_TIMEOUT_MS), false)
  if (res.status === 404) throw new Error(notFoundMessage)
  if (res.status !== 200) throw new Error(`GitHub API returned status code ${res.status}`)
  return res.text()
}
