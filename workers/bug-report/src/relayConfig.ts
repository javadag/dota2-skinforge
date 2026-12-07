// Minimal binding types so no extra dependency (@cloudflare/workers-types) is needed.
export interface KVLike {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
}
export interface R2Like {
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
}
export interface Env {
  /** Secret. Fine-grained PAT, repository "Issues: Read and write" only. `wrangler secret put GITHUB_TOKEN` */
  GITHUB_TOKEN: string
  /** `owner/name`, e.g. javadag/dota2-skinforge */
  GITHUB_REPO: string
  /** KV namespace for rate-limit counters and duplicate fingerprints. */
  STATE: KVLike
  /** Optional: R2 bucket for screenshots. Without it (or SCREENSHOT_PUBLIC_URL) screenshots are dropped. */
  SCREENSHOTS?: R2Like
  /** Public base URL serving the SCREENSHOTS bucket, no trailing slash. */
  SCREENSHOT_PUBLIC_URL?: string
}

export interface Deps {
  fetchImpl?: typeof fetch
  now?: () => number
}

export const LIMITS = {
  maxBodyBytes: 4.5 * 1024 * 1024,
  perIpPerHour: 5,
  perInstallPerDay: 10,
  duplicateTtlSeconds: 30 * 24 * 60 * 60,
  issueCacheTtlSeconds: 300,
  maxIssuesPerQuery: 20,
  maxCommentsPerIssue: 30
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}
