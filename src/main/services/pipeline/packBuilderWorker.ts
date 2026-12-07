import { parentPort, workerData } from 'worker_threads'
import { buildSelectionPack } from './selectionBuilder'
import type { BuildSelectionOptions } from './selectionPack.types'

interface WorkerInput {
  options: Omit<BuildSelectionOptions, 'signal' | 'ensurePackages'>
}

interface MainToWorkerMessage {
  type: 'packages-ready' | 'packages-error'
  message?: string
}

const port = parentPort
if (port) {
  const { options } = workerData as WorkerInput

  const ensurePackages = (groups: string[]): Promise<void> =>
    new Promise((resolve, reject) => {
      const onMessage = (msg: MainToWorkerMessage) => {
        if (msg.type === 'packages-ready') {
          port.off('message', onMessage)
          resolve()
        } else if (msg.type === 'packages-error') {
          port.off('message', onMessage)
          reject(new Error(msg.message || 'Asset download failed.'))
        }
      }
      port.on('message', onMessage)
      port.postMessage({ type: 'ensure-packages', groups })
    })

  void buildSelectionPack({ ...options, ensurePackages }, (progress) => {
    port.postMessage({ type: 'progress', progress })
  })
    .then((result) => {
      port.postMessage({ type: 'done', result })
    })
    .catch((err: unknown) => {
      port.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) })
    })
}
