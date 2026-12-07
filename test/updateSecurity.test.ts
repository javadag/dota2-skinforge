import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { validateUpdateInstallPath, verifyFileSha256 } from '../src/main/services/updates'

test('validateUpdateInstallPath prevents path traversal and non-exe files', () => {
  const tmpDir = path.resolve(os.tmpdir(), 'skinforge-updates-test')
  const validFile = path.join(tmpDir, 'Dota2SkinForge-Portable.exe')

  assert.equal(validateUpdateInstallPath(validFile, tmpDir), true)

  // Disallow path traversal
  const traversal = path.join(tmpDir, '..', 'cmd.exe')
  assert.equal(validateUpdateInstallPath(traversal, tmpDir), false)

  // Disallow files outside updates dir
  assert.equal(validateUpdateInstallPath('C:\\Windows\\System32\\cmd.exe', tmpDir), false)

  // Disallow non-exe extensions
  const badExt = path.join(tmpDir, 'script.bat')
  assert.equal(validateUpdateInstallPath(badExt, tmpDir), false)
})

test('verifyFileSha256 validates file matches expected hash', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-hash-test-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))
  const testFile = path.join(tmpDir, 'test.bin')
  const content = Buffer.from('SkinForge Update Payload 12345')
  fs.writeFileSync(testFile, content)

  const expectedSha = crypto.createHash('sha256').update(content).digest('hex')
  const match = await verifyFileSha256(testFile, expectedSha)
  assert.equal(match, true)

  const wrongSha = '0000000000000000000000000000000000000000000000000000000000000000'
  const mismatch = await verifyFileSha256(testFile, wrongSha)
  assert.equal(mismatch, false)
})

test('installUpdate rejects path traversal or files outside updates directory', async (t) => {
  const { installUpdate } = await import('../src/main/services/updates')
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-install-test-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))
  const evilFile = path.join(tmpDir, 'evil.bat')
  fs.writeFileSync(evilFile, 'echo evil')

  const res = await installUpdate(evilFile, undefined, { updatesDir: tmpDir, skipSpawn: true })
  assert.equal(res.ok, false)
  assert.match(res.error || '', /security violation|extension/i)

  const traversalFile = path.join(tmpDir, '..', 'evil.exe')
  const res2 = await installUpdate(traversalFile, undefined, { updatesDir: tmpDir, skipSpawn: true })
  assert.equal(res2.ok, false)
  assert.match(res2.error || '', /security violation/i)
})

test('installUpdate verifies SHA-256 before launching', async (t) => {
  const { installUpdate } = await import('../src/main/services/updates')
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-install-hash-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))
  const updateExe = path.join(tmpDir, 'Dota2SkinForge-Portable.exe')
  fs.writeFileSync(updateExe, Buffer.from('Legit skinforge binary'))

  const wrongSha = '1111111111111111111111111111111111111111111111111111111111111111'
  const failRes = await installUpdate(updateExe, wrongSha, { updatesDir: tmpDir, skipSpawn: true })
  assert.equal(failRes.ok, false)
  assert.match(failRes.error || '', /integrity check failed/i)

  const correctSha = crypto.createHash('sha256').update(Buffer.from('Legit skinforge binary')).digest('hex')
  const passRes = await installUpdate(updateExe, correctSha, { updatesDir: tmpDir, skipSpawn: true })
  assert.equal(passRes.ok, true)
})

test('downloadUpdate rejects corrupted payload when SHA mismatch occurs', async (t) => {
  const http = await import('node:http')
  const { downloadUpdate } = await import('../src/main/services/updates')

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
    res.end('corrupted file content')
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-dl-test-'))
  t.after(() => {
    server.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  const downloadUrl = `http://127.0.0.1:${port}/update.exe`

  const expectedSha = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'
  const blockedLoopback = await downloadUpdate(downloadUrl, 'test-download.exe', undefined, expectedSha, {
    updatesDir: tmpDir
  })
  assert.equal(blockedLoopback.ok, false)
  assert.match(blockedLoopback.error || '', /untrusted update download URL/i)

  const result = await downloadUpdate(downloadUrl, 'test-download.exe', undefined, expectedSha, {
    updatesDir: tmpDir,
    allowLoopbackHttp: true
  })

  assert.equal(result.ok, false)
  assert.match(result.error || '', /integrity check failed/i)
})

test('downloadUpdate and installUpdate reject missing SHA-256 and untrusted download URLs', async () => {
  const { downloadUpdate, installUpdate } = await import('../src/main/services/updates')

  const untrustedUrlRes = await downloadUpdate('http://evil.example.com/update.exe', 'update.exe', undefined, 'a'.repeat(64))
  assert.equal(untrustedUrlRes.ok, false)
  assert.match(untrustedUrlRes.error || '', /untrusted update download URL/i)

  const foreignRepoRes = await downloadUpdate(
    'https://github.com/attacker/evil-repo/releases/download/v1.0.0/setup.exe',
    'setup.exe',
    undefined,
    'a'.repeat(64)
  )
  assert.equal(foreignRepoRes.ok, false)
  assert.match(foreignRepoRes.error || '', /untrusted update download URL/i)

  const missingShaDownload = await downloadUpdate(
    'https://github.com/javadag/dota2-skinforge/releases/download/v1.0.0/setup.exe',
    'setup.exe'
  )
  assert.equal(missingShaDownload.ok, false)
  assert.match(missingShaDownload.error || '', /missing release SHA-256/i)

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-inst-test-'))
  try {
    const exePath = path.join(tmpDir, 'setup.exe')
    fs.writeFileSync(exePath, 'dummy')
    const missingShaInstall = await installUpdate(exePath, undefined, { updatesDir: tmpDir })
    assert.equal(missingShaInstall.ok, false)
    assert.match(missingShaInstall.error || '', /missing release SHA-256/i)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
