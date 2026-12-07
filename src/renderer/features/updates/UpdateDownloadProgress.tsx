import { RefreshCw } from 'lucide-react'
import type { UpdateDownloadProgress as Progress } from '../../../shared/ipc/updatePayloads.types'

interface UpdateDownloadProgressProps {
  updateProgress?: Progress | null
}

function UpdateDownloadProgress({ updateProgress }: UpdateDownloadProgressProps) {
  return (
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
  )
}

export default UpdateDownloadProgress
