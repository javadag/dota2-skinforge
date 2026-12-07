export interface UpdateAsset {
  name: string
  size: number
  browser_download_url: string
  sha256?: string
}

export interface ReleaseInfo {
  updateAvailable: boolean
  version: string
  displayVersion: string
  currentVersion: string
  name: string
  releaseNotes: string
  publishedAt: string
  htmlUrl: string
  assets: UpdateAsset[]
  portableAsset?: UpdateAsset
  installerAsset?: UpdateAsset
  checksumsAsset?: UpdateAsset
}

export interface UpdateInfo extends Partial<ReleaseInfo> {
  updateAvailable: boolean
  error?: string
}

export interface ReleaseNotesInfo {
  version: string
  releaseNotes: string
  publishedAt: string
  htmlUrl: string
  error?: string
}

export interface UpdateDownloadProgress {
  percent: number
  bytesReceived: number
  totalBytes: number
  speedBytesPerSec: number
}

export interface DownloadUpdateInput {
  assetUrl: string
  filename: string
  expectedSha256?: string
}

export interface InstallUpdateInput {
  filePath: string
  expectedSha256?: string
}

export interface DownloadUpdateResult {
  ok: boolean
  filePath?: string
  sha256?: string
  error?: string
}

export interface InstallUpdateResult {
  ok: boolean
  error?: string
}
