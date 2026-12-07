import type { KVLike } from './relayConfig'

async function hashInstallId(installId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(installId))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32)
}

export async function addIssueOwner(kv: KVLike, issueNumber: number, installId: string): Promise<void> {
  const hash = await hashInstallId(installId)
  const key = `owner:${issueNumber}`
  const existingRaw = await kv.get(key)
  let owners: string[] = []
  if (existingRaw) {
    try {
      const parsed = JSON.parse(existingRaw)
      if (Array.isArray(parsed)) owners = parsed.filter((v): v is string => typeof v === 'string')
    } catch {
      // Ignore malformed owner list
    }
  }
  if (!owners.includes(hash)) {
    owners.push(hash)
    await kv.put(key, JSON.stringify(owners))
  }
}

export async function isIssueOwner(kv: KVLike, issueNumber: number, installId: string): Promise<boolean> {
  const raw = await kv.get(`owner:${issueNumber}`)
  if (!raw) return false
  try {
    const owners = JSON.parse(raw)
    if (!Array.isArray(owners)) return false
    const hash = await hashInstallId(installId)
    return owners.includes(hash)
  } catch {
    return false
  }
}

/**
 * Best-effort fixed-window counter. Increments the key when below `max`; returns `true` when the
 * caller has already exhausted its quota for the window.
 */
export async function consumeRateLimitQuota(kv: KVLike, key: string, max: number, ttlSeconds: number): Promise<boolean> {
  const current = Number((await kv.get(key)) ?? '0')
  if (current >= max) return true
  await kv.put(key, String(current + 1), { expirationTtl: ttlSeconds })
  return false
}
