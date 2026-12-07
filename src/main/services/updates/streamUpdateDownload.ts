import crypto from 'crypto'
import fs from 'fs'
import type { UpdateDownloadProgress } from '../../../shared/ipc/updatePayloads.types'
import { fetchWithVerifiedRedirects } from './trustedUpdateFetch'

const DOWNLOAD_IDLE_TIMEOUT_MS = 30_000

async function closeWriteStream(stream: fs.WriteStream): Promise<void> {
  if (stream.closed) return
  await new Promise<void>((resolve) => {
    stream.once('close', resolve)
    stream.destroy()
  })
}

export async function streamDownloadAndHash(
  targetUrl: string,
  destPath: string,
  onProgress?: (progress: UpdateDownloadProgress) => void,
  allowLoopbackHttp = false
): Promise<string> {
  const controller = new AbortController()
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      controller.abort(new Error('Update download timed out due to inactivity.'))
    }, DOWNLOAD_IDLE_TIMEOUT_MS)
  }

  resetIdleTimer()
  let res: Response
  try {
    res = await fetchWithVerifiedRedirects(targetUrl, { 'User-Agent': 'Dota2SkinForge' }, controller.signal, true, allowLoopbackHttp)
  } catch (err) {
    if (idleTimer) clearTimeout(idleTimer)
    throw err
  }

  if (res.status !== 200 || !res.body) {
    if (idleTimer) clearTimeout(idleTimer)
    throw new Error(`Download failed with status ${res.status}`)
  }

  const totalBytes = parseInt(res.headers.get('content-length') || '0', 10)
  let bytesReceived = 0
  let lastTime = Date.now()
  let bytesSinceLastTime = 0
  let currentSpeed = 0

  const hasher = crypto.createHash('sha256')
  const fileStream = fs.createWriteStream(destPath)
  let streamError: Error | null = null
  fileStream.on('error', (err) => {
    streamError = err
  })

  const reader = res.body.getReader()
  try {
    while (true) {
      resetIdleTimer()
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      if (streamError) throw streamError

      if (!fileStream.write(value)) {
        await new Promise<void>((resolve, reject) => {
          const onDrain = () => {
            fileStream.off('error', onErr)
            resolve()
          }
          const onErr = (err: Error) => {
            fileStream.off('drain', onDrain)
            reject(err)
          }
          fileStream.once('drain', onDrain)
          fileStream.once('error', onErr)
        })
      }
      hasher.update(value)
      bytesReceived += value.length
      bytesSinceLastTime += value.length

      const now = Date.now()
      const delta = now - lastTime
      if (delta >= 400) {
        currentSpeed = (bytesSinceLastTime / delta) * 1000
        lastTime = now
        bytesSinceLastTime = 0
      }

      if (onProgress) {
        const percent = totalBytes > 0 ? Math.min(100, (bytesReceived / totalBytes) * 100) : 0
        onProgress({
          percent: Math.round(percent * 10) / 10,
          bytesReceived,
          totalBytes,
          speedBytesPerSec: Math.round(currentSpeed)
        })
      }
    }

    if (streamError) throw streamError
    await new Promise<void>((resolve, reject) => {
      fileStream.once('error', reject)
      fileStream.end(() => {
        fileStream.off('error', reject)
        resolve()
      })
    })
    return hasher.digest('hex').toLowerCase()
  } catch (err) {
    await reader.cancel().catch(() => {})
    await closeWriteStream(fileStream)
    try {
      if (fs.existsSync(destPath)) fs.unlinkSync(destPath)
    } catch {}
    throw err
  } finally {
    if (idleTimer) clearTimeout(idleTimer)
  }
}
