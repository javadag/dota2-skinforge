import { ArrowLeft, ExternalLink, Loader2, MessageSquare, RefreshCw } from 'lucide-react'
import Button from '../../components/ui/Button'
import BugReportReply from './BugReportReply'
import type { useBugReportHistory } from './useBugReportHistory'

interface BugReportHistoryProps {
  history: ReturnType<typeof useBugReportHistory>
  busyImage: boolean
}

function BugReportHistory({ history, busyImage }: BugReportHistoryProps) {
  const { reports, loadingReports, reportsOffline, selectedReport, selectReport, loadReports, sendingReply } = history
  return selectedReport ? (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="px-6 py-3 border-b border-white/5 flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          disabled={sendingReply}
          onClick={() => selectReport(null)}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="size-3.5" /> All reports
        </button>
        <Button variant="ghost" size="sm" onClick={() => window.skinforge.openExternal(selectedReport.issueUrl)}>
          <ExternalLink className="size-3.5" /> View on GitHub
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-3 select-text">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] text-slate-500">#{selectedReport.issueNumber}</span>
            <h4 className="text-sm font-semibold text-white">{selectedReport.title}</h4>
          </div>
          <span
            className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
              selectedReport.state === 'closed'
                ? 'bg-purple-500/20 text-purple-200 border border-purple-500/30'
                : selectedReport.state === 'open'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-white/10 text-slate-300'
            }`}
          >
            {selectedReport.state === 'closed' ? 'Closed' : selectedReport.state === 'open' ? 'Open' : 'Saved'}
          </span>
        </div>

        {selectedReport.labels.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedReport.labels.map((label) => (
              <span key={label} className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-slate-300">
                {label}
              </span>
            ))}
          </div>
        )}

        <div className="border-t border-white/5 pt-3 flex flex-col gap-2.5">
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <MessageSquare className="size-3.5 text-slate-400" /> Updates &amp; replies ({selectedReport.comments.length})
          </span>
          {selectedReport.comments.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">No replies yet. You can add an update below if you have new details.</p>
          ) : (
            selectedReport.comments.map((c) => (
              <div
                key={c.id}
                className={`rounded-lg border p-3 text-xs flex flex-col gap-1 ${
                  c.fromReporter ? 'border-purple-500/25 bg-purple-500/10' : 'border-white/10 bg-black/25'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className={`font-semibold ${c.fromReporter ? 'text-purple-200' : 'text-emerald-300'}`}>
                    {c.fromReporter ? 'You' : c.author}
                  </span>
                  <span className="text-slate-500">{new Date(c.createdAt).toLocaleString()}</span>
                </div>
                <p className="text-slate-200 whitespace-pre-wrap wrap-break-word">{c.body}</p>
              </div>
            ))
          )}
        </div>
      </div>

      <BugReportReply history={history} busyImage={busyImage} issueNumber={selectedReport.issueNumber} />
    </div>
  ) : (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="px-6 py-2.5 flex items-center justify-between border-b border-white/5 shrink-0">
        <span className="text-xs text-slate-400">
          {reportsOffline ? 'Showing locally saved reports (offline)' : 'Click a report to view replies or add an update'}
        </span>
        <Button variant="ghost" size="sm" onClick={() => void loadReports()} disabled={loadingReports}>
          <RefreshCw className={`size-3.5 ${loadingReports ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-2">
        {loadingReports && reports.length === 0 ? (
          <div className="py-12 flex items-center justify-center text-slate-400 text-xs gap-2">
            <Loader2 className="size-4 animate-spin" /> Loading your reports…
          </div>
        ) : reports.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            You haven&apos;t submitted any bug reports from this installation yet.
          </div>
        ) : (
          reports.map((r) => (
            <button
              key={r.issueNumber}
              type="button"
              onClick={() => selectReport(r.issueNumber)}
              className="w-full text-left rounded-lg border border-white/10 bg-black/25 hover:bg-white/5 p-3 transition-colors cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span>#{r.issueNumber}</span>
                  <span>•</span>
                  <span>{new Date(r.submittedAt).toLocaleDateString()}</span>
                  {r.comments.length > 0 && (
                    <>
                      <span>•</span>
                      <span className="text-slate-300 flex items-center gap-1">
                        <MessageSquare className="size-3" /> {r.comments.length}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-xs font-semibold text-white truncate mt-0.5">{r.title}</div>
              </div>
              <span
                className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  r.state === 'closed'
                    ? 'bg-purple-500/20 text-purple-200 border border-purple-500/30'
                    : r.state === 'open'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-white/10 text-slate-300'
                }`}
              >
                {r.state === 'closed' ? 'Closed' : r.state === 'open' ? 'Open' : 'Saved'}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}

export default BugReportHistory
