import { ImagePlus, Loader2, Send, Trash2 } from 'lucide-react'
import { BUG_REPORT_LIMITS } from '../../../shared/bugReports'
import Button from '../../components/ui/Button'
import type { useBugReportHistory } from './useBugReportHistory'
import { REPORT_FIELD as FIELD } from './reportField'

interface BugReportReplyProps {
  history: ReturnType<typeof useBugReportHistory>
  busyImage: boolean
  issueNumber: number
}

function BugReportReply({ history, busyImage, issueNumber }: BugReportReplyProps) {
  const { replyText, setReplyText, replyScreenshot, setReplyScreenshot, sendingReply, replyError, handlePickReplyImage, handleSendReply } =
    history
  return (
    <div className="px-6 py-3 border-t border-white/5 flex flex-col gap-2 shrink-0 bg-black/20">
      <textarea
        className={`${FIELD} h-20 resize-none`}
        value={replyText}
        maxLength={BUG_REPORT_LIMITS.commentMax}
        placeholder="Add an update, extra details, or reply..."
        onChange={(e) => setReplyText(e.target.value)}
        disabled={sendingReply}
      />
      {replyScreenshot && (
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5">
          <img
            src={`data:${replyScreenshot.mime};base64,${replyScreenshot.dataBase64}`}
            alt="Attached screenshot"
            className="h-8 w-14 object-cover rounded border border-white/10"
          />
          <span className="text-[11px] text-slate-400 flex-1">{(replyScreenshot.sizeBytes / 1024).toFixed(0)} KB attached</span>
          <button
            type="button"
            onClick={() => setReplyScreenshot(null)}
            disabled={sendingReply}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      )}
      {replyError && <div className="text-xs text-rose-300">{replyError}</div>}
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={handlePickReplyImage} disabled={busyImage || sendingReply}>
          <ImagePlus className="size-3.5" /> Attach image
        </Button>
        <Button
          size="sm"
          onClick={() => handleSendReply(issueNumber)}
          disabled={sendingReply || replyText.trim().length < BUG_REPORT_LIMITS.commentMin}
        >
          {sendingReply ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          {sendingReply ? 'Sending…' : 'Send update'}
        </Button>
      </div>
    </div>
  )
}

export default BugReportReply
