import { AlertTriangle, X } from 'lucide-react'
import { useAppStore } from '../../state/useAppStore'
import Button from '../ui/Button'

const TopbarBanners = () => {
  const progress = useAppStore((s) => s.progress)
  const canCancel = useAppStore((s) => s.canCancel)
  const cancelInstall = useAppStore((s) => s.cancelInstall)
  const patchAlertVisible = useAppStore((s) => s.patchAlertVisible)
  const setPatchAlertVisible = useAppStore((s) => s.setPatchAlertVisible)
  const applyMods = useAppStore((s) => s.applyMods)

  const progressPercent = progress && progress.total > 0 ? Math.round((progress.step / progress.total) * 100) : 0

  return (
    <>
      <div
        id="patchAlert"
        className={`flex items-center gap-3 px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/30 text-amber-200 text-xs shrink-0 ${
          patchAlertVisible ? '' : 'hidden'
        }`}
      >
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
        <span className="flex-1">
          Steam updated Dota 2 — your mods were reset. <strong>Re-apply now?</strong>
        </span>
        <Button id="btnReapply" variant="primary" size="sm" onClick={applyMods}>
          Quick Re-apply
        </Button>
        <button
          id="btnDismissAlert"
          type="button"
          className="text-slate-400 hover:text-white text-lg px-2 cursor-pointer transition-colors"
          onClick={() => setPatchAlertVisible(false)}
        >
          ×
        </button>
      </div>

      <div id="progressBar" className={`px-6 py-2 bg-black/30 border-b border-white/5 ${progress ? '' : 'hidden'}`}>
        <div className="flex items-center justify-between gap-3 text-xs text-slate-300 mb-1">
          <span id="progressMsg" className="truncate">
            {progress?.message || 'Working...'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <span id="progressPct" className="font-mono">
              {progressPercent}%
            </span>
            {canCancel && (
              <button
                id="btnCancelApply"
                type="button"
                onClick={cancelInstall}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        </div>
        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
          <div
            id="progressFill"
            className="h-full bg-linear-to-r from-purple-500 to-cyan-400 rounded-full transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </>
  )
}

export default TopbarBanners
