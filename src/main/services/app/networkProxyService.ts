/**
 * Network Proxy Service
 *
 * Applies the user's optional proxy setting to Electron's default session so
 * `net.fetch` asset downloads can traverse ISP/DPI blocks (e.g. local SOCKS5/HTTP
 * proxies like v2rayN, Clash, Shadowsocks, or corporate proxies).
 */

import { normalizeProxyUrl } from '../../../shared/constants/appConfig'
import { getElectronApp } from './appPaths'
import { storedProxyUrl } from './settingsService'

export async function applyProxyUrl(rawProxyUrl?: string): Promise<string> {
  const normalized = normalizeProxyUrl(rawProxyUrl) ?? ''
  try {
    const electronApp = getElectronApp()
    if (!electronApp?.isReady?.()) return normalized
    const { session } = require('electron') as typeof import('electron')
    const defaultSession = session?.defaultSession
    if (!defaultSession || typeof defaultSession.setProxy !== 'function') return normalized

    if (normalized) {
      await defaultSession.setProxy({
        mode: 'fixed_servers',
        proxyRules: normalized,
        proxyBypassRules: '<local>'
      })
    } else {
      await defaultSession.setProxy({ mode: 'system' })
    }
  } catch (err) {
    console.warn('[NetworkProxy] Failed to apply proxy configuration:', err)
  }
  return normalized
}

export async function applyProxyFromSettings(): Promise<string> {
  return applyProxyUrl(storedProxyUrl())
}
