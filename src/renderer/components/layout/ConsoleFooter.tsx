import { cn } from 'cn'
import { Check, ChevronUp, Copy, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../state/useAppStore'

const ConsoleFooter = () => {
  const logs = useAppStore((s) => s.logs)
  const isConsoleOpen = useAppStore((s) => s.isConsoleOpen)
  const toggleConsole = useAppStore((s) => s.toggleConsole)
  const clearLogs = useAppStore((s) => s.clearLogs)
  const logContainerRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)
  const [seenCount, setSeenCount] = useState(logs.length)

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight
    }
  }, [logs])

  useEffect(() => {
    if (isConsoleOpen || logs.length < seenCount) {
      setSeenCount(logs.length)
    }
  }, [isConsoleOpen, logs.length, seenCount])

  const unreadLogs = isConsoleOpen ? [] : logs.slice(seenCount)
  const hasUnreadError = unreadLogs.some((entry) => entry.type === 'error')
  const hasUnreadWarn = unreadLogs.some((entry) => entry.type === 'warn')
  const latestLog = logs.length > 0 ? logs[logs.length - 1].message : 'Ready'

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!logs.length) return
    try {
      const text = logs.map((entry) => `[${entry.time}] [${entry.type.toUpperCase()}] ${entry.message}`).join('\n')
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    clearLogs()
    setSeenCount(0)
  }

  const dotClass = hasUnreadError
    ? 'bg-rose-400 shadow-[0_0_8px_#fb7185] animate-pulse'
    : hasUnreadWarn
      ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24] animate-pulse'
      : 'bg-cyan-400 shadow-[0_0_6px_#06b6d4]'

  return (
    <footer className="relative w-full shrink-0 z-20 bg-[#0a0d14]/95 border-t border-white/5 backdrop-blur-md flex flex-col transition-all">
      <div
        id="consoleToggle"
        className="flex items-center gap-2.5 px-5 py-2 cursor-pointer text-[11px] font-semibold text-slate-400 hover:text-white hover:bg-white/5 transition-colors select-none"
        onClick={toggleConsole}
      >
        <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dotClass)} />
        <span className="text-[10px] font-bold tracking-wider text-slate-400">ACTIVITY LOG</span>
        <span id="cfStatus" className="flex-1 font-mono text-[11px] text-slate-400 truncate">
          {latestLog}
        </span>
        {logs.length > 0 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Copy activity logs"
              onClick={handleCopy}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            <button
              type="button"
              title="Clear activity logs"
              onClick={handleClear}
              className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
        <ChevronUp
          id="cfChevron"
          className={cn('w-3.5 h-3.5 text-slate-400 transition-transform duration-200', isConsoleOpen && 'rotate-180')}
        />
      </div>

      <div
        id="consoleBody"
        className={cn('overflow-hidden transition-all duration-300', isConsoleOpen ? 'h-32.5 border-t border-white/5' : 'h-0')}
      >
        <div
          id="logOutput"
          ref={logContainerRef}
          className="h-full overflow-y-auto px-5 py-2.5 font-mono text-[11px] flex flex-col gap-1 select-text"
        >
          {logs.map((entry) => (
            <div
              key={entry.id}
              className={cn(
                'flex items-start gap-2 leading-relaxed',
                entry.type === 'error'
                  ? 'text-rose-400'
                  : entry.type === 'warn'
                    ? 'text-amber-300'
                    : entry.type === 'success'
                      ? 'text-emerald-300'
                      : 'text-slate-400'
              )}
            >
              <span className="opacity-60">[{entry.time}]</span>
              <span>{entry.message}</span>
            </div>
          ))}
        </div>
      </div>
    </footer>
  )
}

export default ConsoleFooter
