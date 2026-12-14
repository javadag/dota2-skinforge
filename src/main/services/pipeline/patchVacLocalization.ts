/**
 * Replaces Valve's generic VAC mismatch warning inside SkinForge's VPK with a
 * clear instruction to re-apply the loadout after a Dota 2 update.
 *
 * When a Dota 2 patch updates `dota.signatures` while `gameinfo_branchspecific.gi`
 * still mounts SkinForge, VAC blocks matchmaking — and SkinForge's VPK is still
 * loaded at higher priority, so overriding `resource/localization/dota_<lang>.txt`
 * lets players immediately see why matchmaking is blocked and how to fix it.
 */

import fs from 'fs'
import path from 'path'
import * as vpk from '../dota/vpkService'
import type { VpkIndex } from '../dota/vpkFormat'

const VAC_LOCALIZATION_OVERRIDES: Readonly<Record<string, string>> = {
  DOTA_VAC_Warning_Header_Solo: 'Dota 2 was updated. Close Dota 2, open SkinForge, and click Apply to re-sync your loadout.',
  DOTA_VAC_Verification_Header_Solo:
    'Dota 2 was updated and needs to be re-synced. Close Dota 2, open SkinForge, and click Apply to re-apply your loadout.'
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Read Dota 2's configured Steam language from `appmanifest_570.acf`, defaulting to `english`. */
export function detectDotaLanguage(dotaGameDir: string): string {
  try {
    const manifestPath = path.resolve(dotaGameDir, '..', '..', '..', 'appmanifest_570.acf')
    if (!fs.existsSync(manifestPath)) return 'english'
    const content = fs.readFileSync(manifestPath, 'utf-8')
    const match = content.match(/"language"\s+"([a-z0-9_-]+)"/i)
    return match?.[1]?.toLowerCase() || 'english'
  } catch {
    return 'english'
  }
}

/**
 * Patch only the VAC warning localization keys in-place, preserving the rest of
 * the file (including UTF-8 BOM and CRLF line endings) byte-for-byte.
 */
export function patchVacWarningLocalization(content: string): { content: string; patchedKeys: string[] } {
  let updated = content
  const patchedKeys: string[] = []

  for (const [key, replacement] of Object.entries(VAC_LOCALIZATION_OVERRIDES)) {
    const pattern = new RegExp(`^([ \\t]*"${escapeRegExp(key)}"[ \\t]+)"((?:[^"\\\\]|\\\\.)*)"`, 'im')
    if (!pattern.test(updated)) continue
    updated = updated.replace(pattern, `$1"${replacement}"`)
    patchedKeys.push(key)
  }

  return { content: updated, patchedKeys }
}

/**
 * Extract the user's current `dota_<lang>.txt` (and `dota_english.txt`) from
 * Valve's VPK, patch the VAC mismatch warnings, and stage them for VPK packing.
 */
export function stageVacWarningLocalization(
  dotaGameDir: string,
  dotaVpkIndex: VpkIndex,
  stageEntry: (vpkPath: string, data: Buffer, overwrite?: boolean) => void
): string[] {
  const languages = new Set<string>(['english', detectDotaLanguage(dotaGameDir)])
  const stagedPaths: string[] = []

  for (const language of languages) {
    const vpkPath = `resource/localization/dota_${language}.txt`
    const raw = vpk.readVpkEntry(dotaVpkIndex, vpkPath)
    if (!raw) continue

    const { content, patchedKeys } = patchVacWarningLocalization(raw.toString('utf-8'))
    if (patchedKeys.length === 0) continue

    stageEntry(vpkPath, Buffer.from(content, 'utf-8'), true)
    stagedPaths.push(vpkPath)
  }

  return stagedPaths
}
