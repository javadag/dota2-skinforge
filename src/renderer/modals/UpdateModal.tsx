import { ArrowDownToLine, CheckCircle2, ExternalLink, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import React, { useState } from 'react'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { ReleaseNotesMarkdown } from '../components/ui/ReleaseNotesMarkdown'
import { useAppStore } from '../state/useAppStore'

export const UpdateModal: React.FC = () => {
  const isUpdateModalOpen = useAppStore((s) => s.isUpdateModalOpen)
  const setUpdateModalOpen = useAppStore((s) => s.setUpdateModalOpen)
  const updateInfo = useAppStore((s) => s.updateInfo)
  const updateStatus = useAppStore((s) => s.updateStatus)
  const updateProgress = useAppStore((s) => s.updateProgress)
  const downloadedUpdateSha256 = useAppStore((s) => s.downloadedUpdateSha256)
  const downloadUpdate = useAppStore((s) => s.downloadUpdate)
  const installUpdate = useAppStore((s) => s.installUpdate)

  const [selectedFormat, setSelectedFormat] = useState<'portable' | 'installer'>('portable')

  if (!isUpdateModalOpen || !updateInfo) return null

  const isLinux = typeof window !== 'undefined' && window.appInfo?.platform === 'linux'
  const portableAsset = updateInfo.portableAsset
  const installerAsset = updateInfo.installerAsset
  const effectiveFormat: 'portable' | 'installer' =
    selectedFormat === 'portable' ? (portableAsset ? 'portable' : 'installer') : installerAsset ? 'installer' : 'portable'
  const chosenAsset = effectiveFormat === 'portable' ? portableAsset : installerAsset

  const formatSize = (bytes?: number) => (bytes ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : '')

  const handleStartDownload = () => {
    if (!chosenAsset) return
    downloadUpdate(chosenAsset.browser_download_url, chosenAsset.name, chosenAsset.sha256)
  }

  const handleOpenGitHub = () => {
    if (updateInfo.htmlUrl && window.skinforge?.openExternal) {
      window.skinforge.openExternal(updateInfo.htmlUrl)
    }
  }

  return (
    <Modal
      id="updateModal"
      isOpen
      onClose={() => setUpdateModalOpen(false)}
      canClose={updateStatus !== 'downloading'}
      maxWidth="max-w-lg"
      title={
        <span className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-400">
            <Sparkles className="size-4.5" />
          </span>
          <span className="flex items-center gap-2">
            Update Available
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-semibold font-mono">
              {updateInfo.displayVersion}
            </span>
          </span>
        </span>
      }
      subtitle={`Current version: ${updateInfo.currentVersion || 'Installed'}`}
    >
      <div className="p-6 flex flex-col gap-5">
        {/* Release Notes */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold text-slate-300 flex items-center justify-between">
            <span>Release Notes</span>
            <button
              type="button"
              onClick={handleOpenGitHub}
              className="text-[11px] text-purple-400 hover:text-purple-300 flex items-center gap-1 cursor-pointer"
            >
              View on GitHub <ExternalLink className="size-3" />
            </button>
          </div>
          <ReleaseNotesMarkdown className="max-h-48 overflow-y-auto rounded-xl bg-black/40 border border-white/5 p-3.5 text-xs text-slate-300 font-sans leading-relaxed">
            {updateInfo.releaseNotes || 'No release notes provided.'}
          </ReleaseNotesMarkdown>
        </div>

        {/* Package Type Selector */}
        {!isLinux && updateStatus !== 'downloading' && updateStatus !== 'downloaded' && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold text-slate-300">Choose Download Format</div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!portableAsset}
                onClick={() => setSelectedFormat('portable')}
                className={`p-3 rounded-xl border text-left transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  effectiveFormat === 'portable' && portableAsset
                    ? 'bg-purple-500/15 border-purple-500/50 text-white shadow-lg shadow-purple-500/10'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <div className="text-xs font-bold text-white">Portable Executable</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {portableAsset ? `Single .exe, no installation (${formatSize(portableAsset.size)})` : 'Not available for this release'}
                </div>
              </button>

              <button
                type="button"
                disabled={!installerAsset}
                onClick={() => setSelectedFormat('installer')}
                className={`p-3 rounded-xl border text-left transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  effectiveFormat === 'installer' && installerAsset
                    ? 'bg-purple-500/15 border-purple-500/50 text-white shadow-lg shadow-purple-500/10'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <div className="text-xs font-bold text-white">Windows Installer</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {installerAsset ? `Setup .exe with shortcuts (${formatSize(installerAsset.size)})` : 'Not available for this release'}
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Downloading Progress Bar */}
        {updateStatus === 'downloading' && (
          <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white flex items-center gap-2">
                <RefreshCw className="size-3.5 animate-spin text-purple-400" />
                Downloading update...
              </span>
              <span className="font-mono text-purple-300 font-bold">{updateProgress ? `${updateProgress.percent}%` : 'Starting...'}</span>
            </div>

            <div className="w-full h-2 rounded-full bg-black/50 overflow-hidden">
              <div
                className="h-full bg-linear-to-r from-purple-500 to-indigo-400 transition-all duration-200"
                style={{ width: `${updateProgress?.percent || 0}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
              <span>
                {updateProgress
                  ? `${(updateProgress.bytesReceived / (1024 * 1024)).toFixed(1)} / ${(updateProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                  : 'Connecting...'}
              </span>
              <span>
                {updateProgress && updateProgress.speedBytesPerSec > 0
                  ? `${(updateProgress.speedBytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
                  : ''}
              </span>
            </div>
          </div>
        )}

        {/* Downloaded Ready to Install */}
        {updateStatus === 'downloaded' && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
            <CheckCircle2 className="size-6 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-emerald-300">Update downloaded successfully!</div>
              <div className="text-[11px] text-emerald-200/70 mt-0.5">Click below to launch the new version and close the current app.</div>
              {downloadedUpdateSha256 && (
                <div className="mt-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/60 border border-emerald-500/20 text-[10px] text-emerald-300 font-mono">
                  <ShieldCheck className="size-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Integrity verified (SHA-256: {downloadedUpdateSha256.slice(0, 16)}...)</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Error Notification */}
        {updateStatus === 'error' && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            Failed to download update automatically. You can download it directly from GitHub Releases.
          </div>
        )}

        {isLinux && (
          <div className="p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-slate-300 leading-relaxed">
            In-app self-updates are not enabled on Linux yet. Download the latest <code className="text-purple-300">.AppImage</code> from
            GitHub Releases and replace your current file.
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          {updateStatus !== 'downloading' && (
            <Button id="btnUpdateLater" variant="ghost" onClick={() => setUpdateModalOpen(false)}>
              Later
            </Button>
          )}

          {isLinux && (
            <Button id="btnOpenLinuxRelease" variant="primary" onClick={handleOpenGitHub} disabled={!updateInfo.htmlUrl}>
              <ExternalLink className="size-4 mr-1.5" />
              Download on GitHub Releases
            </Button>
          )}

          {!isLinux && updateStatus !== 'downloading' && updateStatus !== 'downloaded' && (
            <Button id="btnStartUpdateDownload" variant="primary" onClick={handleStartDownload} disabled={!chosenAsset}>
              <ArrowDownToLine className="size-4 mr-1.5" />
              Download & Update
            </Button>
          )}

          {!isLinux && updateStatus === 'downloaded' && (
            <Button id="btnInstallUpdateNow" variant="primary" onClick={installUpdate}>
              <RefreshCw className="size-4 mr-1.5" />
              Install & Restart Now
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
