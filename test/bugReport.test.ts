import test from 'node:test'
import assert from 'node:assert/strict'
import {
  redactSensitive,
  validateBugReport,
  BUG_REPORT_LIMITS,
  computeFingerprint,
  buildIssueBody,
  buildIssueTitle,
  validateBugReportComment,
  buildCommentBody,
  IN_APP_FOLLOWUP_FOOTER
} from '../src/shared/bugReports'
import { validBody } from './helpers/bugReportFixtures'

test('redactSensitive removes user paths, tokens, emails and steam ids', () => {
  const out = redactSensitive(
    'C:\\Users\\Joad\\AppData\\x token ghp_abcdefghijklmnopqrstuvwxyz0123 mail a.b@c.io id 76561198012345678 /home/bob/file'
  )
  assert.ok(!out.includes('Joad'))
  assert.ok(!out.includes('ghp_'))
  assert.ok(!out.includes('a.b@c.io'))
  assert.ok(!out.includes('76561198012345678'))
  assert.ok(!out.includes('bob'))
  assert.ok(out.includes('C:\\Users\\<user>'))
})

test('validateBugReport enforces required fields and sanitises input', () => {
  assert.equal(validateBugReport(null).ok, false)
  assert.equal(validateBugReport(validBody({ title: 'abc' })).ok, false)
  assert.equal(validateBugReport(validBody({ description: 'short' })).ok, false)
  assert.equal(validateBugReport(validBody({ installId: '../../x' })).ok, false)
  assert.equal(validateBugReport(validBody({ screenshot: { mime: 'image/svg+xml', dataBase64: 'AAAA' } })).ok, false)

  const res = validateBugReport(validBody({ title: 'x'.repeat(500), logs: Array.from({ length: 500 }, (_, i) => `l${i}`).join('\n') }))
  assert.ok(res.ok)
  if (res.ok) {
    assert.equal(res.value.title.length, BUG_REPORT_LIMITS.titleMax)
    assert.equal(res.value.logs.split('\n').length, BUG_REPORT_LIMITS.logsMaxLines)
    assert.ok(res.value.logs.endsWith('l499'))
  }
})

test('fingerprint ignores case and punctuation but not content', async () => {
  const a = await computeFingerprint('Install FAILS!', 'It crashes, again.')
  const b = await computeFingerprint('install fails', 'it crashes again')
  const c = await computeFingerprint('install fails', 'different problem')
  assert.equal(a, b)
  assert.notEqual(a, c)
})

test('issue body defuses mentions and cannot be broken out of the log fence', () => {
  const v = validateBugReport(validBody({ description: 'ping @octocat see #12 now', logs: 'a\n```\n@evil' }))
  assert.ok(v.ok)
  if (!v.ok) return
  const body = buildIssueBody(v.value, 'https://img.example/x.png')
  assert.ok(!body.includes('@octocat'))
  assert.ok(!body.includes('#12'))
  assert.ok(body.includes('````\na\n```\n@evil\n````'))
  assert.ok(body.includes('![screenshot](https://img.example/x.png)'))
  assert.equal(buildIssueTitle('Hi @bob'), '[Bug] Hi @\u200bbob')
})

test('validateBugReportComment and buildCommentBody sanitise and defuse input', () => {
  assert.equal(validateBugReportComment({ message: 'hi', installId: 'install-1234-abcd' }).ok, false)
  const v = validateBugReportComment({
    message: 'ping @octocat see #12 token ghp_abcdefghijklmnopqrstuvwxyz0123',
    installId: 'install-1234-abcd'
  })
  assert.ok(v.ok)
  if (!v.ok) return
  assert.ok(!v.value.message.includes('ghp_'))
  const body = buildCommentBody(v.value.message)
  assert.ok(!body.includes('@octocat'))
  assert.ok(!body.includes('#12'))
  assert.ok(body.includes(IN_APP_FOLLOWUP_FOOTER))
})
