import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { getGameinfoPath, hasModEntry } from '../src/main/services/dota/gameinfoService'
import { getSignaturesPath } from '../src/main/services/dota/signatureService'
import { packVpk } from '../src/main/services/dota/vpkService'

test('a failed signature update restores gameinfo and removes the newly copied pack', async (t) => {
  // Keep the process check independent of the developer's running applications.
  const original = childProcess.execFile
  Object.defineProperty(childProcess, 'execFile', {
    value: Object.assign(() => assert.fail('expected a promisified process check'), {
      [promisify.custom]: async () => ({ stdout: '', stderr: '' })
    })
  })
  syncBuiltinESMExports()
  t.after(() => {
    childProcess.execFile = original
    syncBuiltinESMExports()
  })
  const { installPack } = await import('../src/main/services/pipeline/packInstaller')
  const game = fs.mkdtempSync(path.join(os.tmpdir(), 'skinforge-install-'))
  t.after(() => fs.rmSync(game, { recursive: true, force: true }))
  const gameinfo = getGameinfoPath(game)
  const stockGameinfo = Buffer.from('"GameInfo"\r\n{\r\n\t"FileSystem"\r\n\t{\r\n\t}\r\n}\r\n')
  fs.mkdirSync(path.dirname(gameinfo), { recursive: true })
  fs.writeFileSync(gameinfo, stockGameinfo)
  // A directory at the signature path makes the update fail on both Windows and Linux.
  fs.mkdirSync(getSignaturesPath(game), { recursive: true })

  const outDir = path.join(game, 'staging')
  fs.mkdirSync(outDir)
  const dirVpk = path.join(outDir, 'pak01_dir.vpk')
  const chunkVpk = path.join(outDir, 'pak01_000.vpk')
  assert.equal(packVpk([{ vpkPath: 'materials/test.vmat_c', source: Buffer.from('asset') }], dirVpk).ok, true)

  const modFolder = 'skinforge'
  const installed = path.join(game, modFolder)
  let reachedSigning = false
  const result = await installPack(
    game,
    { outDir, dirVpk, chunkVpk, files: 1, bytes: 5, patchBlocks: 1, itemsGameBytes: 0, packBytes: fs.statSync(dirVpk).size },
    ({ step }) => {
      if (step === 3) {
        reachedSigning = true
        assert.ok(hasModEntry(fs.readFileSync(gameinfo, 'utf8'), modFolder))
        assert.ok(fs.existsSync(path.join(installed, 'pak01_dir.vpk')))
      }
    },
    modFolder
  )

  assert.equal(reachedSigning, true)
  assert.ok(!result.success)
  assert.match(result.error, /^EISDIR:/)
  assert.equal(result.patchedCount, 1)
  assert.deepEqual(fs.readFileSync(gameinfo), stockGameinfo)
  assert.equal(fs.existsSync(installed), false)
  assert.ok(fs.existsSync(dirVpk))
})
