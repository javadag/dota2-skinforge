import fs from 'fs'
import path from 'path'
import { Worker } from 'worker_threads'
import { ensureStateFilePath, getAppRoot, getAssetCacheDir } from '../app/appPaths'
import { ensurePackagesForGroups } from '../assets/assetDeliveryService'
import { CancelledError, throwIfAborted } from './cancelError'
import type { ProgressCallback } from './pipelineStatus'
import { buildSelectionPack } from './selectionBuilder'
import type { BuildSelectionOptions, BuildSelectionResult } from './selectionPack.types'

type WorkerMessage =
  | { type: 'progress'; progress: { step: number; total: number; message: string } }
  | { type: 'ensure-packages'; groups: string[] }
  | { type: 'done'; result: BuildSelectionResult }
  | { type: 'error'; message: string }

function resolveWorkerScriptPath(): string | null {
  const candidate = path.join(__dirname, 'packBuilderWorker.js')
  return fs.existsSync(candidate) ? candidate : null
}

/**
 * Runs VDF parsing, schema compilation, wearable merging, and VPK packing in a Worker thread
 * when the compiled Electron bundle is present, keeping the main process responsive.
 * Falls back to in-process execution in `tsx` CLI/test environments.
 */
export async function runPackBuilder(
  options: Omit<BuildSelectionOptions, 'ensurePackages'>,
  onProgress: ProgressCallback = () => {}
): Promise<BuildSelectionResult> {
  const { signal, ...serializableOptions } = options
  throwIfAborted(signal)

  const workerPath = resolveWorkerScriptPath()
  if (!workerPath) {
    return await buildSelectionPack({ ...serializableOptions, signal }, onProgress)
  }

  return await new Promise<BuildSelectionResult>((resolve, reject) => {
    let settled = false
    const worker = new Worker(workerPath, {
      workerData: { options: serializableOptions },
      env: {
        ...process.env,
        SKINFORGE_ASSET_CACHE: getAssetCacheDir(),
        SKINFORGE_STATE_DIR: path.dirname(ensureStateFilePath('_worker_probe')),
        SKINFORGE_APP_ROOT: getAppRoot()
      }
    })

    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      fn()
    }

    const onAbort = () => {
      void worker.terminate().catch(() => {})
      finish(() => reject(new CancelledError()))
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    worker.on('message', (msg: WorkerMessage) => {
      if (settled) return
      if (msg.type === 'progress') {
        onProgress(msg.progress)
      } else if (msg.type === 'ensure-packages') {
        void ensurePackagesForGroups(msg.groups, (m) => onProgress({ step: 4, total: 5, message: m }), undefined, signal)
          .then(() => {
            if (!settled) worker.postMessage({ type: 'packages-ready' })
          })
          .catch((err: unknown) => {
            if (!settled) worker.postMessage({ type: 'packages-error', message: err instanceof Error ? err.message : String(err) })
          })
      } else if (msg.type === 'done') {
        finish(() => resolve(msg.result))
      } else if (msg.type === 'error') {
        finish(() => reject(new Error(msg.message)))
      }
    })

    worker.on('error', (err) => finish(() => reject(err)))
    worker.on('exit', (code) => {
      if (!settled && code !== 0) {
        finish(() => reject(new Error(`Pack builder worker exited with code ${code}`)))
      }
    })
  })
}
