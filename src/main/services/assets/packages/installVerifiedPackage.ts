import fs from 'fs'
import path from 'path'
import type { AssetPackageEntry } from '../../../../shared/assets/packageManifest'
import { extractTarBrotliSafely } from '../archiveUtils'

export async function installVerifiedPackage(
  group: string,
  entry: AssetPackageEntry,
  expectedSha: string,
  tempPkgPath: string,
  tempExtractDir: string,
  finalGroupDir: string,
  oldBackup: string
): Promise<string> {
  await extractTarBrotliSafely(tempPkgPath, tempExtractDir)

  // Write package state verification marker
  const state = {
    group,
    version: entry.version,
    sha256: expectedSha,
    installedAt: new Date().toISOString()
  }
  await fs.promises.writeFile(path.join(tempExtractDir, '.package_state.json'), JSON.stringify(state, null, 2), 'utf8')

  // 4. Atomic directory swap: move old cache aside before promoting new cache, restoring on failure.
  let movedOld = false
  if (fs.existsSync(finalGroupDir)) {
    await fs.promises.rename(finalGroupDir, oldBackup)
    movedOld = true
  }
  try {
    await fs.promises.rename(tempExtractDir, finalGroupDir)
  } catch (renameErr) {
    if (movedOld && fs.existsSync(oldBackup) && !fs.existsSync(finalGroupDir)) {
      await fs.promises.rename(oldBackup, finalGroupDir).catch(() => {})
    }
    throw renameErr
  }
  if (movedOld) {
    fs.promises.rm(oldBackup, { recursive: true, force: true }).catch(() => {})
  }
  return finalGroupDir
}
