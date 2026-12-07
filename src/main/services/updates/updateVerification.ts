import fs from 'fs'
import path from 'path'
import { computeFileSha256 } from '../assets/archiveUtils'

export const SHA256_HEX = /^[a-f0-9]{64}$/i
export const verifiedReleaseAssets = new Map<string, { url: string; sha256: string }>()

export const verifiedDownload: { latest: { filePath: string; sha256: string } | null } = { latest: null }

/**
 * Validates that an executable to run is an `.exe` inside the updates directory,
 * preventing path traversal or execution of arbitrary files.
 */
export function validateUpdateInstallPath(filePath: string, updatesDir: string): boolean {
  if (!filePath || typeof filePath !== 'string' || !filePath.toLowerCase().endsWith('.exe')) return false
  const relative = path.relative(path.resolve(updatesDir), path.resolve(filePath))
  return !relative.startsWith('..') && !path.isAbsolute(relative)
}

/**
 * Verifies that a file on disk matches the expected SHA-256 hash.
 */
export async function verifyFileSha256(filePath: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash || !fs.existsSync(filePath)) return false
  try {
    const actual = await computeFileSha256(filePath)
    return actual.toLowerCase() === expectedHash.trim().toLowerCase()
  } catch {
    return false
  }
}
