import type { Env } from './relayConfig'

function imageExtension(bytes: Uint8Array, mime: string): string | null {
  const startsWith = (...sig: number[]) => sig.every((b, i) => bytes[i] === b)
  if (mime === 'image/png' && startsWith(0x89, 0x50, 0x4e, 0x47)) return 'png'
  if (mime === 'image/jpeg' && startsWith(0xff, 0xd8, 0xff)) return 'jpg'
  if (
    mime === 'image/webp' &&
    startsWith(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
    return 'webp'
  return null
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

export async function storeReportScreenshot(
  env: Env,
  screenshot: { mime: string; dataBase64: string } | undefined,
  keyPrefix: string
): Promise<string | null | undefined> {
  if (!screenshot || !env.SCREENSHOTS || !env.SCREENSHOT_PUBLIC_URL) return undefined
  const bytes = base64ToBytes(screenshot.dataBase64)
  const ext = bytes ? imageExtension(bytes, screenshot.mime) : null
  if (!bytes || !ext) return null
  const key = `bug-reports/${keyPrefix}.${ext}`
  await env.SCREENSHOTS.put(key, bytes, { httpMetadata: { contentType: screenshot.mime } })
  return `${env.SCREENSHOT_PUBLIC_URL}/${key}`
}
