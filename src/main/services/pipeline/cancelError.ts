export class CancelledError extends Error {
  constructor(message = 'Operation cancelled.') {
    super(message)
    this.name = 'CancelledError'
  }
}

export function isCancelledError(err: unknown): boolean {
  return err instanceof CancelledError || (err instanceof Error && err.name === 'CancelledError')
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new CancelledError()
}
