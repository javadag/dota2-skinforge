import test from 'node:test'
import assert from 'node:assert/strict'
import { type Env, handleRequest, LIMITS } from '../workers/bug-report/src/index'
import { MemKV, validBody } from './helpers/bugReportFixtures'
import { githubFetch, workerRequest, PNG_B64 } from './helpers/bugReportWorkerFixtures'

test('worker: creates labelled issue, never leaks the token, dedupes, rate-limits', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const env: Env = { GITHUB_TOKEN: 'ghp_secret_token_value_1234567890', GITHUB_REPO: 'o/r', STATE: new MemKV() }
  const deps = { fetchImpl: githubFetch(calls), now: () => 5_000_000 }

  const res = await handleRequest(workerRequest(validBody()), env, deps)
  assert.equal(res.status, 201)
  const text = await res.text()
  assert.ok(!text.includes('ghp_secret'))
  assert.equal(JSON.parse(text).issueNumber, 7)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.github.com/repos/o/r/issues')
  const sentBody = JSON.parse(String(calls[0].init.body))
  assert.deepEqual(sentBody.labels, ['bug', 'user-reported'])
  assert.ok(sentBody.title.startsWith('[Bug] '))
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${env.GITHUB_TOKEN}`)

  // Same report from a different install: existing issue returned, no second GitHub call.
  const dup = await handleRequest(workerRequest(validBody({ installId: 'other-install-9999' }), '2.2.2.2'), env, deps)
  const dupJson = await dup.json()
  assert.equal(dupJson.duplicate, true)
  assert.equal(dupJson.issueUrl, 'https://github.com/o/r/issues/7')
  assert.equal(calls.length, 1)

  // Per-IP limit.
  let status = 0
  for (let i = 0; i <= LIMITS.perIpPerHour; i++) {
    status = (
      await handleRequest(
        workerRequest(validBody({ title: `Bug number ${i} here`, installId: `install-${1000 + i}-xx` }), '9.9.9.9'),
        env,
        deps
      )
    ).status
  }
  assert.equal(status, 429)
})

test('worker: rejects bad method, content type, malformed and invalid bodies; GitHub failure is generic', async () => {
  const env: Env = { GITHUB_TOKEN: 't', GITHUB_REPO: 'o/r', STATE: new MemKV() }
  const calls: { url: string; init: RequestInit }[] = []
  const deps = { fetchImpl: githubFetch(calls, 500), now: () => 1 }

  assert.equal((await handleRequest(new Request('https://relay.test/', { method: 'GET' }), env, deps)).status, 405)
  assert.equal((await handleRequest(new Request('https://relay.test/', { method: 'POST', body: 'x' }), env, deps)).status, 415)
  const bad = new Request('https://relay.test/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{nope' })
  assert.equal((await handleRequest(bad, env, deps)).status, 400)
  assert.equal((await handleRequest(workerRequest(validBody({ title: 'a' })), env, deps)).status, 400)

  const fail = await handleRequest(workerRequest(validBody(), '3.3.3.3'), env, deps)
  assert.equal(fail.status, 502)
  assert.ok(!(await fail.text()).includes('500'))
})

test('worker: screenshot is validated by magic bytes and linked from the issue', async () => {
  const puts: string[] = []
  const env: Env = {
    GITHUB_TOKEN: 't',
    GITHUB_REPO: 'o/r',
    STATE: new MemKV(),
    SCREENSHOTS: { put: async (k: string) => void puts.push(k) },
    SCREENSHOT_PUBLIC_URL: 'https://img.test'
  }
  const calls: { url: string; init: RequestInit }[] = []
  const deps = { fetchImpl: githubFetch(calls), now: () => 42 }

  const fake = Buffer.from('not an image at all').toString('base64')
  const rejected = await handleRequest(
    workerRequest(validBody({ screenshot: { mime: 'image/png', dataBase64: fake } }), '4.4.4.4'),
    env,
    deps
  )
  assert.equal(rejected.status, 400)
  assert.equal(puts.length, 0)

  const accepted = await handleRequest(
    workerRequest(validBody({ screenshot: { mime: 'image/png', dataBase64: PNG_B64 } }), '5.5.5.5'),
    env,
    deps
  )
  assert.equal(accepted.status, 201)
  assert.equal(puts.length, 1)
  assert.ok(puts[0].endsWith('.png'))
  assert.ok(String(JSON.parse(String(calls[0].init.body)).body).includes(`https://img.test/${puts[0]}`))
})
