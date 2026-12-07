import path from 'path'

function escapeBatchValue(value: string): string {
  // Reject newlines/quotes so values cannot break out of `set "VAR=..."` lines.
  return value.replace(/[\r\n"]/g, '').replace(/%/g, '%%')
}

export interface PortableReplaceScriptOptions {
  /** Launch the updated executable after replacement completes (default: true). */
  launchAfterReplace?: boolean
  /** Number of ~1s retry attempts while waiting for the running portable wrapper to exit (default: 60). */
  maxAttempts?: number
}

/**
 * Builds a Windows `.cmd` helper script that waits for the running portable `.exe`
 * to exit, replaces it in-place with the verified download, relaunches it, and self-deletes.
 *
 * Uses `cmd.exe` instead of `powershell.exe` because Windows PowerShell 5.1 silently exits
 * without running `-EncodedCommand` when spawned with `DETACHED_PROCESS` (`detached: true`).
 */
export function buildPortableReplaceScript(sourcePath: string, targetPath: string, options?: PortableReplaceScriptOptions): string {
  const resolvedSrc = path.win32.resolve(sourcePath)
  const resolvedDst = path.win32.resolve(targetPath)
  const launchAfterReplace = options?.launchAfterReplace ?? true
  const maxAttempts = Math.max(1, Math.floor(options?.maxAttempts ?? 60))

  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    `set "SRC=${escapeBatchValue(resolvedSrc)}"`,
    `set "DST=${escapeBatchValue(resolvedDst)}"`,
    `set "SRC_DIR=${escapeBatchValue(path.win32.dirname(resolvedSrc))}"`,
    `set "DST_DIR=${escapeBatchValue(path.win32.dirname(resolvedDst))}"`,
    'set "MOVED=0"',
    `for /L %%I in (1,1,${maxAttempts}) do (`,
    '  move /Y "%SRC%" "%DST%" >nul 2>&1',
    '  if not errorlevel 1 (',
    '    set "MOVED=1"',
    '    goto :after_move',
    '  )',
    '  ping 127.0.0.1 -n 2 >nul',
    ')',
    ':after_move'
  ]

  if (launchAfterReplace) {
    lines.push('if "%MOVED%"=="1" (', '  start "" /D "%DST_DIR%" "%DST%"', ') else (', '  start "" /D "%SRC_DIR%" "%SRC%"', ')')
  }

  lines.push('(goto) 2>nul & del /F /Q "%~f0"')
  return `${lines.join('\r\n')}\r\n`
}
