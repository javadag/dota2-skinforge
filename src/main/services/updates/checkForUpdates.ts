import type { ReleaseInfo } from '../../../shared/ipc/updatePayloads.types'
import { APP_CONFIG } from '../../../shared/constants/appConfig'
import { parseChecksums, parseReleaseInfo } from './releaseMetadata'
import { fetchGitHubText } from './trustedUpdateFetch'
import { SHA256_HEX, verifiedReleaseAssets } from './updateVerification'

export async function checkForUpdates(currentVersion: string, repo: string = APP_CONFIG.githubRepo): Promise<ReleaseInfo> {
  const rawData = await fetchGitHubText(
    `https://api.github.com/repos/${repo}/releases/latest`,
    { 'User-Agent': 'Dota2SkinForge', Accept: 'application/vnd.github.v3+json' },
    'No releases found.'
  )

  let json: Record<string, unknown>
  try {
    json = JSON.parse(rawData) as Record<string, unknown>
  } catch (err) {
    throw new Error(`Failed to parse release response: ${err}`, { cause: err })
  }

  const info = parseReleaseInfo(json, currentVersion)
  if (info.checksumsAsset?.browser_download_url && (!info.portableAsset?.sha256 || !info.installerAsset?.sha256)) {
    try {
      const checksumsText = await fetchGitHubText(
        info.checksumsAsset.browser_download_url,
        { 'User-Agent': 'Dota2SkinForge' },
        'Checksums asset not found.'
      )
      if (checksumsText) {
        const checksumMap = parseChecksums(checksumsText)
        if (info.portableAsset && checksumMap[info.portableAsset.name]) {
          info.portableAsset.sha256 = checksumMap[info.portableAsset.name]
        }
        if (info.installerAsset && checksumMap[info.installerAsset.name]) {
          info.installerAsset.sha256 = checksumMap[info.installerAsset.name]
        }
      }
    } catch {
      // Missing checksums asset will fail verification before executing an update.
    }
  }
  verifiedReleaseAssets.clear()
  for (const asset of [info.portableAsset, info.installerAsset]) {
    if (asset?.browser_download_url && asset.sha256 && SHA256_HEX.test(asset.sha256)) {
      verifiedReleaseAssets.set(asset.browser_download_url, {
        url: asset.browser_download_url,
        sha256: asset.sha256.toLowerCase()
      })
    }
  }
  return info
}

/** Fetches the release notes for one installed version (used by the first-run What's New dialog). */
export async function getReleaseNotesForVersion(
  version: string,
  repo: string = APP_CONFIG.githubRepo
): Promise<{ version: string; releaseNotes: string; publishedAt: string; htmlUrl: string }> {
  const cleanVersion = version.trim().replace(/^v/i, '')
  const rawData = await fetchGitHubText(
    `https://api.github.com/repos/${repo}/releases/tags/v${encodeURIComponent(cleanVersion)}`,
    { 'User-Agent': 'Dota2SkinForge', Accept: 'application/vnd.github.v3+json' },
    'Release notes are not available for this version.'
  )

  try {
    const release = JSON.parse(rawData) as Record<string, unknown>
    return {
      version: cleanVersion,
      releaseNotes: String(release.body || '').trim(),
      publishedAt: String(release.published_at || ''),
      htmlUrl: String(release.html_url || `https://github.com/${repo}/releases/tag/v${cleanVersion}`)
    }
  } catch (err) {
    throw new Error('Failed to parse release notes response.', { cause: err })
  }
}
