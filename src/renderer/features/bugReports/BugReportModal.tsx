import { Bug, CheckCircle2, ExternalLink } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { useAppStore } from '../../state/useAppStore'
import BugReportForm from './BugReportForm'
import BugReportHistory from './BugReportHistory'
import { useBugReportDraft } from './useBugReportDraft'
import { useBugReportHistory } from './useBugReportHistory'

type Tab = 'new' | 'history'

const BugReportModal = () => {
  const isOpen = useAppStore((s) => s.isBugReportOpen)
  const setOpen = useAppStore((s) => s.setBugReportOpen)

  const [tab, setTab] = useState<Tab>('new')
  const overlayRef = useRef<HTMLDivElement>(null)

  const [busyImage, setBusyImage] = useState(false)
  const history = useBugReportHistory(setBusyImage)
  const { loadReports, reports, sendingReply } = history
  const draft = useBugReportDraft(isOpen, overlayRef, loadReports, setBusyImage)
  const { done, phase, issueUrl } = draft

  const close = useCallback(() => {
    if (phase === 'sending' || sendingReply) return
    setOpen(false)
  }, [phase, sendingReply, setOpen])
  if (!isOpen) return null

  return (
    <Modal
      id="bugReportModal"
      isOpen
      onClose={close}
      canClose={phase !== 'sending' && !sendingReply}
      overlayRef={overlayRef}
      maxWidth="max-w-xl"
      bodyClassName="flex flex-col min-h-0 overflow-hidden"
      title={
        <span className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <Bug className="size-4.5" />
          </span>
          Report a Bug
        </span>
      }
      subtitle="Creates a public issue on our GitHub repository."
    >
      <div className="flex items-center gap-1 px-6 pt-3 pb-2 border-b border-white/5 shrink-0">
        <button
          type="button"
          disabled={phase === 'sending' || sendingReply}
          onClick={() => setTab('new')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
            tab === 'new' ? 'bg-purple-500/20 text-purple-200 border border-purple-500/30' : 'text-slate-400 hover:text-white'
          }`}
        >
          New Report
        </button>
        <button
          type="button"
          disabled={phase === 'sending' || sendingReply}
          onClick={() => {
            setTab('history')
            void loadReports()
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer flex items-center gap-1.5 ${
            tab === 'history' ? 'bg-purple-500/20 text-purple-200 border border-purple-500/30' : 'text-slate-400 hover:text-white'
          }`}
        >
          My Reports
          {reports.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] text-slate-200">{reports.length}</span>
          )}
        </button>
      </div>

      {tab === 'history' ? (
        <BugReportHistory history={history} busyImage={busyImage} />
      ) : done ? (
        <div className="p-8 flex flex-col items-center text-center gap-3">
          <CheckCircle2 className="size-12 text-emerald-400" />
          <h4 className="text-lg font-bold text-white">{phase === 'duplicate' ? 'Already reported' : 'Report sent. Thank you!'}</h4>
          <p className="text-sm text-slate-400 max-w-sm">
            {phase === 'duplicate'
              ? 'This bug has already been reported, so no new issue was created.'
              : 'Your report was created as a GitHub issue and will be reviewed.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            {issueUrl && (
              <Button variant="ghost" onClick={() => window.skinforge.openExternal(issueUrl)}>
                <ExternalLink className="size-4" /> View issue
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                setTab('history')
                void loadReports()
              }}
            >
              My Reports
            </Button>
            <Button onClick={() => setOpen(false)}>Close</Button>
          </div>
        </div>
      ) : (
        <BugReportForm draft={draft} busyImage={busyImage} close={close} />
      )}
    </Modal>
  )
}

export default BugReportModal
