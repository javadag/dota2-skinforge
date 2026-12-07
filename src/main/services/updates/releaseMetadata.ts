import path from 'path'
import type { UpdateAsset, ReleaseInfo } from '../../../shared/ipc/updatePayloads.types'

/**
 * Parses sha256 checksums from manifest text or release notes.
 * Matches standard format: `<64-hex-hash> [* ]<filename>`
 */
export function parseChecksums(manifestText: string): Record<string, string> {
  const result: Record<string, string> = {}
  if (!manifestText) return result
  for (const line of manifestText.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const match = trimmed.match(/^([a-fA-F0-9]{64})\s+[*]?(.+)$/)
    if (match) {
      result[path.basename(match[2].trim())] = match[1].toLowerCase()
    }
  }
  return result
}

/**
 * Compare two semver strings (e.g. `'1.3.1'` vs `'v1.4.0'`).
 * Returns true if `latestVersion` is strictly newer than `currentVersion`.
 */
export function isNewerVersion(currentVersion: string, latestVersion: string): boolean {
  const clean = (v: string) => v.trim().replace(/^v/i, '')
  const cParts = clean(currentVersion)
    .split(/[-+]/)[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0)
  const lParts = clean(latestVersion)
    .split(/[-+]/)[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0)

  while (cParts.length < 3) cParts.push(0)
  while (lParts.length < 3) lParts.push(0)

  for (let i = 0; i < 3; i++) {
    if (lParts[i] > cParts[i]) return true
    if (lParts[i] < cParts[i]) return false
  }

  return currentVersion.includes('-') && !latestVersion.includes('-')
}

export function parseReleaseInfo(release: Record<string, unknown>, currentVersion: string): ReleaseInfo {
  const tagName = String(release?.tag_name || '').trim()
  const cleanVersion = tagName.replace(/^v/i, '')
  const rawAssets = Array.isArray(release?.assets) ? (release.assets as Record<string, unknown>[]) : []
  const assets: UpdateAsset[] = rawAssets.map((a) => ({
    name: String(a.name || ''),
    size: Number(a.size || 0),
    browser_download_url: String(a.browser_download_url || '')
  }))

  const portableAsset = assets.find((a) => a.name.toLowerCase().includes('portable') && a.name.endsWith('.exe'))
  const installerAsset = assets.find(
    (a) => (a.name.toLowerCase().includes('setup') || a.name.toLowerCase().includes('installer')) && a.name.endsWith('.exe')
  )
  const checksumsAsset = assets.find((a) => a.name.toLowerCase() === 'sha256sums.txt' || a.name.toLowerCase() === 'checksums.txt')

  const bodyChecksums = parseChecksums(String(release?.body || ''))
  if (portableAsset && bodyChecksums[portableAsset.name]) portableAsset.sha256 = bodyChecksums[portableAsset.name]
  if (installerAsset && bodyChecksums[installerAsset.name]) installerAsset.sha256 = bodyChecksums[installerAsset.name]

  return {
    updateAvailable: isNewerVersion(currentVersion, cleanVersion),
    version: cleanVersion,
    displayVersion: tagName.startsWith('v') ? tagName : `v${cleanVersion}`,
    currentVersion,
    name: String(release?.name || tagName),
    releaseNotes: String(release?.body || ''),
    publishedAt: String(release?.published_at || ''),
    htmlUrl: String(release?.html_url || ''),
    assets,
    portableAsset,
    installerAsset,
    checksumsAsset
  }
}
