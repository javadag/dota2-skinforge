import { APP_CONFIG } from '../../../shared/constants/appConfig'
import Button from '../../components/ui/Button'
import { useAppStore } from '../../state/useAppStore'

function UpdateSettings() {
  const checkForUpdates = useAppStore((s) => s.checkForUpdates)
  const updateStatus = useAppStore((s) => s.updateStatus)
  const updateInfo = useAppStore((s) => s.updateInfo)
  const setUpdateModalOpen = useAppStore((s) => s.setUpdateModalOpen)
  const appInfo = typeof window !== 'undefined' ? window.appInfo : null

  return (
    <div className="p-5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-4">
      <div className="text-xs font-bold uppercase tracking-wider text-purple-400">Application Updates</div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
        <div>
          <div className="text-xs font-semibold text-white flex items-center gap-2">
            <span>SkinForge Version</span>
            <span className="font-mono text-purple-300 font-bold">{appInfo?.displayVersion || APP_CONFIG.displayVersion}</span>
            {updateStatus === 'up-to-date' && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                Up to date
              </span>
            )}
            {(updateStatus === 'available' || updateStatus === 'downloaded') && updateInfo?.displayVersion && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 font-semibold">
                {updateStatus === 'downloaded' ? `Ready: ${updateInfo.displayVersion}` : `New: ${updateInfo.displayVersion}`}
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            {updateStatus === 'checking'
              ? 'Checking GitHub for new releases...'
              : updateStatus === 'downloading'
                ? 'Downloading update...'
                : updateStatus === 'downloaded'
                  ? `Update ${updateInfo?.displayVersion ?? ''} is downloaded and ready to install.`
                  : updateStatus === 'available'
                    ? `A newer version (${updateInfo?.displayVersion}) is ready to download.`
                    : updateStatus === 'error'
                      ? 'Could not connect to GitHub releases.'
                      : 'Checks the official GitHub repository for new releases.'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {(updateStatus === 'available' || updateStatus === 'downloaded') && (
            <Button id="btnViewUpdate" variant="primary" size="sm" onClick={() => setUpdateModalOpen(true)}>
              {updateStatus === 'downloaded' ? 'Install Update' : 'View Update'}
            </Button>
          )}
          <Button
            id="btnCheckUpdates"
            variant="secondary"
            size="sm"
            onClick={() => checkForUpdates(true)}
            disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
          >
            {updateStatus === 'checking' ? 'Checking...' : 'Check for Updates'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default UpdateSettings
