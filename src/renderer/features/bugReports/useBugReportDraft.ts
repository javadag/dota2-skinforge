import { useEffect, useMemo, useState, type RefObject } from 'react'
import { BUG_REPORT_LIMITS, redactSensitive, type BugReportDiagnostics } from '../../../shared/bugReports'
import { useAppStore } from '../../state/useAppStore'

type ReportPhase = 'editing' | 'sending' | 'sent' | 'duplicate'

export interface Screenshot {
  mime: 'image/png' | 'image/jpeg'
  dataBase64: string
  sizeBytes: number
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

export function useBugReportDraft(
  isOpen: boolean,
  overlayRef: RefObject<HTMLDivElement | null>,
  loadReports: () => Promise<void>,
  setBusyImage: (busy: boolean) => void
) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [steps, setSteps] = useState('')
  const [includeLogs, setIncludeLogs] = useState(true)
  const [showPreview, setShowPreview] = useState(false)
  const [screenshot, setScreenshot] = useState<Screenshot | null>(null)
  const [phase, setPhase] = useState<ReportPhase>('editing')
  const [error, setError] = useState<string | null>(null)
  const [issueUrl, setIssueUrl] = useState<string | undefined>()
  const [context, setContext] = useState<{ diagnostics: BugReportDiagnostics; errors: string; configured: boolean } | null>(null)
  const logs = useAppStore((s) => s.logs)
  const activeTab = useAppStore((s) => s.activeTab)
  const status = useAppStore((s) => s.status)

  const logText = useMemo(
    () =>
      redactSensitive(
        logs
          .slice(-BUG_REPORT_LIMITS.logsMaxLines)
          .map((l) => `[${l.time}] [${l.type}] ${l.message}`)
          .join('\n')
      ),
    [logs]
  )

  // Load diagnostics each time the dialog opens; start a fresh form after a completed submit.
  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    if (phase === 'sent' || phase === 'duplicate') {
      setTitle('')
      setDescription('')
      setSteps('')
      setScreenshot(null)
      setPhase('editing')
      setIssueUrl(undefined)
    }
    setError(null)
    window.skinforge
      .getBugReportContext({
        activeTab,
        dotaFound: status?.validDotaDir,
        modsInstalled: status?.installed
      })
      .then((ctx) => {
        if (!cancelled) setContext(ctx)
      })
      .catch(() => {
        if (cancelled) return
        setContext(null)
        setError('Could not load diagnostic information. Please close and reopen this dialog.')
      })
    void loadReports()
    return () => {
      cancelled = true
    }
    // Only on open; the form must not reset while the user is typing.
  }, [isOpen])

  const configured = context?.configured ?? true
  const canSubmit =
    Boolean(context) &&
    phase === 'editing' &&
    configured &&
    title.trim().length >= BUG_REPORT_LIMITS.titleMin &&
    description.trim().length >= BUG_REPORT_LIMITS.descriptionMin

  const handleCapture = async () => {
    setBusyImage(true)
    setError(null)
    try {
      // Hide this dialog for the capture so the screenshot shows the app, not the form.
      const el = overlayRef.current
      if (el) el.style.visibility = 'hidden'
      await nextFrame()
      const res = await window.skinforge.captureBugScreenshot()
      if (el) el.style.visibility = 'visible'
      if (res.ok && res.mime && res.dataBase64) setScreenshot({ mime: res.mime, dataBase64: res.dataBase64, sizeBytes: res.sizeBytes ?? 0 })
      else setError(res.error ?? 'Could not capture the window.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not capture the window.')
    } finally {
      if (overlayRef.current) overlayRef.current.style.visibility = 'visible'
      setBusyImage(false)
    }
  }

  const handlePick = async () => {
    setBusyImage(true)
    setError(null)
    try {
      const res = await window.skinforge.pickBugScreenshot()
      if (res.ok && res.mime && res.dataBase64) setScreenshot({ mime: res.mime, dataBase64: res.dataBase64, sizeBytes: res.sizeBytes ?? 0 })
      else if (!res.canceled) setError(res.error ?? 'Could not attach that image.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not attach that image.')
    } finally {
      setBusyImage(false)
    }
  }

  const handleSubmit = async () => {
    if (!context || !canSubmit) return
    setPhase('sending')
    setError(null)
    try {
      const res = await window.skinforge.submitBugReport({
        title,
        description,
        steps,
        logs: logText,
        includeLogs,
        diagnostics: context.diagnostics,
        screenshot: screenshot ? { mime: screenshot.mime, dataBase64: screenshot.dataBase64 } : undefined
      })
      if (res.ok) {
        setIssueUrl(res.issueUrl)
        setPhase(res.duplicate ? 'duplicate' : 'sent')
        void loadReports()
        useAppStore.getState().addLog(res.duplicate ? 'Bug report already exists.' : 'Bug report submitted. Thank you!', 'success')
      } else {
        setPhase('editing')
        setError(res.error ?? 'Failed to send the report.')
        useAppStore.getState().addLog(`Bug report failed: ${res.error ?? 'unknown error'}`, 'error')
      }
    } catch (e) {
      setPhase('editing')
      setError(e instanceof Error ? e.message : 'Failed to send the report.')
    }
  }
  const previewText = context
    ? [
        JSON.stringify(context.diagnostics, null, 2),
        includeLogs && context.errors ? `\n--- main process errors ---\n${redactSensitive(context.errors)}` : '',
        includeLogs ? `\n--- app log ---\n${logText}` : ''
      ].join('\n')
    : ''

  const done = phase === 'sent' || phase === 'duplicate'

  return {
    title,
    setTitle,
    description,
    setDescription,
    steps,
    setSteps,
    includeLogs,
    setIncludeLogs,
    showPreview,
    setShowPreview,
    screenshot,
    setScreenshot,
    phase,
    issueUrl,
    configured,
    canSubmit,
    handleCapture,
    handlePick,
    handleSubmit,
    previewText,
    error,
    done
  }
}
