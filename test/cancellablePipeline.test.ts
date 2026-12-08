import assert from 'node:assert/strict'
import test from 'node:test'
import { downloadAndInstallPackage } from '../src/main/services/assets/packages/downloadAndInstallPackage'
import { CancelledError, isCancelledError } from '../src/main/services/pipeline/cancelError'
import { cancelActiveInstall } from '../src/main/services/pipeline/packInstaller'
import { buildSelectionPack } from '../src/main/services/pipeline/selectionBuilder'

test('downloadAndInstallPackage stops immediately when AbortSignal is aborted without retrying', async () => {
  const controller = new AbortController()
  let attempts = 0
  const fakeFetch: typeof fetch = async (_url, init) => {
    attempts += 1
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new CancelledError()), { once: true })
      setTimeout(() => controller.abort(), 15)
    })
  }

  await assert.rejects(
    () =>
      downloadAndInstallPackage(
        'test_cancel_group',
        { file: 'test.tar.br', version: '1', sha256: 'a'.repeat(64), size: 1024 },
        undefined,
        fakeFetch,
        controller.signal
      ),
    (err) => isCancelledError(err)
  )
  assert.equal(attempts, 1)
})

test('buildSelectionPack rejects immediately with CancelledError when signal is already aborted', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    () => buildSelectionPack({ dotaGameDir: 'nonexistent', picks: [], signal: controller.signal }),
    (err) => isCancelledError(err)
  )
})

test('cancelActiveInstall returns false when no install is active', () => {
  assert.equal(cancelActiveInstall(), false)
})
