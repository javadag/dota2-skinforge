import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { submitBugReport, SUBMIT_COOLDOWN_MS, listBugReports, commentOnBugReport } from '../src/main/services/bugReports'
import type { BugReportSubmitInput } from '../src/shared/ipc/bugReportPayloads.types'
import { diagnostics } from './helpers/bugReportFixtures'

test('client: not configured, success, local duplicate, cooldown, errors', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bugreport-'))
  const stateFile = path.join(dir, 'state.json')
  const input: BugReportSubmitInput = {
    title: 'Crash on install',
    description: 'Crashes when I click install.',
    includeLogs: true,
    logs: 'x',
    diagnostics
  }

  assert.equal((await submitBugReport(input, { endpoint: '', stateFile })).code, 'not_configured')

  let sent: Record<string, unknown> | null = null
  const ok = (async (_u: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body))
    return new Response(JSON.stringify({ ok: true, issueUrl: 'https://github.com/o/r/issues/1', issueNumber: 1 }), { status: 201 })
  }) as unknown as typeof fetch
  let t = 1_000_000
  const opts = { endpoint: 'https://relay.test', stateFile, fetchImpl: ok, now: () => t }

  const first = await submitBugReport(input, opts)
  assert.ok(first.ok && !first.duplicate && first.issueNumber === 1)
  assert.ok(sent && !('token' in sent))

  const again = await submitBugReport(input, opts)
  assert.ok(again.ok && again.duplicate && again.issueUrl)

  const other: BugReportSubmitInput = { ...input, title: 'Totally different bug', description: 'Something else happens here.' }
  t += 1000
  assert.equal((await submitBugReport(other, opts)).code, 'cooldown')

  t += SUBMIT_COOLDOWN_MS
  const limited = (async () => new Response('{}', { status: 429 })) as unknown as typeof fetch
  assert.equal((await submitBugReport(other, { ...opts, fetchImpl: limited })).code, 'rate_limited')
  const down = (async () => {
    throw new TypeError('fetch failed')
  }) as unknown as typeof fetch
  assert.equal((await submitBugReport(other, { ...opts, fetchImpl: down })).code, 'network')
  const broken = (async () => new Response('oops', { status: 500 })) as unknown as typeof fetch
  assert.equal((await submitBugReport(other, { ...opts, fetchImpl: broken })).code, 'server')
  assert.equal((await submitBugReport({ ...input, title: 'x' }, opts)).code, 'invalid')
})

test('client: listBugReports and commentOnBugReport handle live, offline, and reply flows', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bugreport-track-'))
  const stateFile = path.join(dir, 'state.json')
  const submitFetch = (async () =>
    new Response(JSON.stringify({ ok: true, issueUrl: 'https://github.com/o/r/issues/12', issueNumber: 12 }), {
      status: 201
    })) as unknown as typeof fetch

  await submitBugReport(
    { title: 'Icon missing', description: 'Ability icon does not show up.', includeLogs: false, diagnostics },
    { endpoint: 'https://relay.test', stateFile, fetchImpl: submitFetch }
  )

  const offlineFetch = (async () => {
    throw new TypeError('offline')
  }) as unknown as typeof fetch
  const offline = await listBugReports({ endpoint: 'https://relay.test', stateFile, fetchImpl: offlineFetch })
  assert.equal(offline.offline, true)
  assert.equal(offline.reports.length, 1)
  assert.equal(offline.reports[0].issueNumber, 12)
  assert.equal(offline.reports[0].state, 'unknown')

  const liveFetch = (async (url: string) => {
    if (url.includes('/issues?numbers=12')) {
      return new Response(
        JSON.stringify({
          ok: true,
          issues: [
            {
              issueNumber: 12,
              issueUrl: 'https://github.com/o/r/issues/12',
              title: '[Bug] Icon missing',
              state: 'open',
              labels: ['bug'],
              updatedAt: '2026-01-01T00:00:00Z',
              comments: []
            }
          ]
        }),
        { status: 200 }
      )
    }
    return new Response(
      JSON.stringify({
        ok: true,
        comment: { id: 9, author: 'You', fromReporter: true, body: 'Fixed in v2?', createdAt: '2026-01-01T01:00:00Z' }
      }),
      { status: 201 }
    )
  }) as unknown as typeof fetch

  const live = await listBugReports({ endpoint: 'https://relay.test', stateFile, fetchImpl: liveFetch })
  assert.equal(live.offline, undefined)
  assert.equal(live.reports[0].state, 'open')

  const reply = await commentOnBugReport(
    { issueNumber: 12, message: 'Fixed in v2?' },
    { endpoint: 'https://relay.test', stateFile, fetchImpl: liveFetch }
  )
  assert.equal(reply.ok, true)
  assert.equal(reply.comment?.body, 'Fixed in v2?')
})
