import { APP_CONFIG } from '../../../../shared/constants/appConfig'
import { getElectronApp } from '../../app/appPaths'

/**
 * Prefer Electron's `net.fetch` when running in the packaged/desktop app so downloads
 * respect Windows system proxy settings, VPNs, and the OS certificate store. Fall back
 * to Node's global `fetch` in CLI scripts and unit tests.
 */
export function getDefaultFetch(): typeof fetch {
  try {
    const app = getElectronApp()
    if (app?.isReady?.()) {
      const { net } = require('electron') as typeof import('electron')
      if (typeof net?.fetch === 'function') {
        return net.fetch.bind(net) as unknown as typeof fetch
      }
    }
  } catch {
    // Running outside Electron (CLI scripts or unit tests).
  }
  return fetch
}

export class NonRetryableDownloadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NonRetryableDownloadError'
  }
}

const PROXY_ERROR_PATTERN =
  /ERR_PROXY_CONNECTION_FAILED|ERR_NO_SUPPORTED_PROXIES|ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_AUTH_REQUESTED|ERR_SOCKS_CONNECTION_FAILED/i

const NETWORK_BLOCK_ERROR_PATTERN =
  /ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_CONNECTION_ABORTED|ERR_CONNECTION_REFUSED|ERR_CONNECTION_TIMED_OUT|ERR_TIMED_OUT|ERR_NAME_NOT_RESOLVED|ERR_SSL_PROTOCOL_ERROR|ERR_CERT_|ERR_EMPTY_RESPONSE|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ECONNRESET|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNABORTED|Download timed out|fetch failed/i

function describeNetworkError(err: unknown): string {
  if (!(err instanceof Error)) return String(err)
  const cause = (err as Error & { cause?: unknown }).cause
  if (cause instanceof Error) {
    const code = (cause as Error & { code?: string }).code
    return code ? `${err.message} (${code}: ${cause.message})` : `${err.message} (${cause.message})`
  }
  if (cause && typeof cause === 'object' && 'code' in cause) {
    return `${err.message} (${String((cause as { code: unknown }).code)})`
  }
  return err.message
}

function getCdnHostname(): string {
  try {
    return new URL(APP_CONFIG.cdnUrl).hostname || 'the asset server'
  } catch {
    return 'the asset server'
  }
}

/**
 * Formats an asset download failure with the underlying error code plus an actionable
 * hint when the connection appears blocked, reset, timed out, or misrouted by a proxy.
 */
export function formatDownloadError(group: string, err: unknown, options?: { hasProxy?: boolean }): string {
  const detail = describeNetworkError(err)
  const base = `Failed to download "${group}" assets: ${detail}`

  if (PROXY_ERROR_PATTERN.test(detail)) {
    return `${base}. Check your Proxy URL in Settings -> Network (or clear it to use your system proxy/VPN).`
  }
  if (NETWORK_BLOCK_ERROR_PATTERN.test(detail)) {
    const hostLabel = getCdnHostname()
    if (options?.hasProxy) {
      return `${base}. Your proxy or network could not reach ${hostLabel}. Check your Proxy URL in Settings -> Network or try a VPN.`
    }
    return `${base}. Your network or ISP may be blocking or resetting the connection to ${hostLabel}. Try enabling a VPN or configuring a Proxy in Settings -> Network.`
  }
  return base
}

/**
 * Reads the bundled cosmetic package manifest (`data/cosmetic-packages.json`).
 *
 * Each app build ships its own hash-pinned `.tar.br` package manifest so older
 * versions never collide with newer R2 uploads or legacy `.zip` manifests.
 */
