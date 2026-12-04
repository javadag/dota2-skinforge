import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { detectDotaPathWithSteamRoots, getLinuxSteamPaths, hasDotaProcessInPsOutput } from '../src/main/services/dota/dotaService'
import {
  getSignaturesPath,
  isGameinfoSigned,
  isSignaturesRequired,
  restoreSignatures,
  updateSignaturesForGameinfo
} from '../src/main/services/dota/signatureService'
import { loadIndex, packVpk } from '../src/main/services/dota/vpkService'

test('getLinuxSteamPaths includes native, Flatpak, and Snap Steam directories', () => {
  const paths = getLinuxSteamPaths('/home/tester')
  assert.ok(paths.some((p) => p.endsWith(path.join('.local', 'share', 'Steam'))))
  assert.ok(paths.some((p) => p.includes('com.valvesoftware.Steam')))
  assert.ok(paths.some((p) => p.includes('snap')))
})

test('detectDotaPathWithSteamRoots resolves Dota 2 from a POSIX libraryfolders.vdf', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-linux-steam-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const steamRoot = path.join(root, 'steam')
  const altLibrary = path.join(root, 'games-drive')
  const dotaGameDir = path.join(altLibrary, 'steamapps', 'common', 'dota 2 beta', 'game')

  fs.mkdirSync(path.join(steamRoot, 'steamapps'), { recursive: true })
  fs.mkdirSync(path.join(dotaGameDir, 'dota'), { recursive: true })
  fs.writeFileSync(path.join(dotaGameDir, 'dota', 'gameinfo.gi'), '"GameInfo" {}', 'utf8')

  const vdfLibPath = altLibrary.replace(/\\/g, '/')
  fs.writeFileSync(
    path.join(steamRoot, 'steamapps', 'libraryfolders.vdf'),
    `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${vdfLibPath}"\n\t}\n}\n`,
    'utf8'
  )

  const detected = detectDotaPathWithSteamRoots([steamRoot], 'linux')
  assert.equal(detected, path.resolve(dotaGameDir))
})

test('hasDotaProcessInPsOutput matches dota2 and dota2.exe without matching SkinForge', () => {
  assert.equal(hasDotaProcessInPsOutput('systemd\ndota2-skinforge\nelectron\n'), false)
  assert.equal(hasDotaProcessInPsOutput('systemd\n  dota2  \nsteam\n'), true)
  assert.equal(hasDotaProcessInPsOutput('wine\ndota2.exe\n'), true)
})

test('signatureService handles Linux native without dota.signatures while keeping Windows strict', (t) => {
  const tmpDota = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sig-linux-none-'))
  t.after(() => fs.rmSync(tmpDota, { recursive: true, force: true }))
  const dotaDir = path.join(tmpDota, 'dota')
  fs.mkdirSync(dotaDir, { recursive: true })
  fs.writeFileSync(path.join(dotaDir, 'gameinfo_branchspecific.gi'), '"GameInfo"\n{\n}\n', 'utf8')

  // Linux native without dota.signatures: signatures are optional
  assert.equal(isSignaturesRequired(tmpDota, 'linux'), false)
  assert.equal(isGameinfoSigned(tmpDota, null, 'linux'), true)
  const linuxRes = updateSignaturesForGameinfo(tmpDota, null, 'linux')
  assert.equal(linuxRes.success, true)
  if (linuxRes.success) assert.equal(linuxRes.skipped, true)

  // Windows without dota.signatures: strictly required and must fail
  assert.equal(isSignaturesRequired(tmpDota, 'win32'), true)
  assert.equal(isGameinfoSigned(tmpDota, null, 'win32'), false)
  const winRes = updateSignaturesForGameinfo(tmpDota, null, 'win32')
  assert.equal(winRes.success, false)
})

test('signatureService prefers bin/linuxsteamrt64/dota.signatures on Linux and preserves POSIX separators', (t) => {
  const tmpDota = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sig-linux-rt-'))
  t.after(() => fs.rmSync(tmpDota, { recursive: true, force: true }))
  const sigDir = path.join(tmpDota, 'bin', 'linuxsteamrt64')
  const dotaDir = path.join(tmpDota, 'dota')
  fs.mkdirSync(sigDir, { recursive: true })
  fs.mkdirSync(dotaDir, { recursive: true })
  fs.writeFileSync(path.join(dotaDir, 'gameinfo_branchspecific.gi'), '"GameInfo"\n{\n}\n', 'utf8')

  const sigFile = path.join(sigDir, 'dota.signatures')
  fs.writeFileSync(sigFile, '.../../../dota/bin/libclient.so~SHA1:ABC;CRC:123\nDIGEST:TEST\n', 'utf8')

  assert.equal(getSignaturesPath(tmpDota, 'linux'), sigFile)
  assert.equal(isSignaturesRequired(tmpDota, 'linux'), true)
  assert.equal(isGameinfoSigned(tmpDota, null, 'linux'), false)

  const signed = updateSignaturesForGameinfo(tmpDota, null, 'linux')
  assert.equal(signed.success, true)
  assert.equal(isGameinfoSigned(tmpDota, null, 'linux'), true)
  assert.match(fs.readFileSync(sigFile, 'utf8'), /\.\.\.\/\.\.\/\.\.\/dota\/gameinfo_branchspecific\.gi~SHA1:/)

  const restored = restoreSignatures(tmpDota, null, 'linux')
  assert.equal(restored.success, true)
  assert.equal(isGameinfoSigned(tmpDota, null, 'linux'), false)
})

test('packVpk lowercases filenames for Linux case-sensitivity safety', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-vpk-case-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))

  const outVpk = path.join(tmpDir, 'pak01_dir.vpk')
  packVpk(
    [
      { vpkPath: 'models/Heroes/Axe/Axe_Weapon.VMDL_C', source: Buffer.from('test-model') },
      { vpkPath: 'scripts/items/Items_Game.TXT', source: Buffer.from('test-items') }
    ],
    outVpk
  )

  const index = loadIndex(outVpk)
  assert.ok(index.entries.has('models/heroes/axe/axe_weapon.vmdl_c'))
  assert.ok(index.entries.has('scripts/items/items_game.txt'))
})
