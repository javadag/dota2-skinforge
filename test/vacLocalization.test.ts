import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { detectDotaLanguage, patchVacWarningLocalization } from '../src/main/services/pipeline/patchVacLocalization'

test('patchVacWarningLocalization replaces VAC warning keys while preserving BOM and surrounding entries', () => {
  const sample = [
    '\uFEFF"lang"',
    '{',
    '\t"Language"\t"English"',
    '\t"Tokens"',
    '\t{',
    '\t\t"DOTA_Other_Key"\t"Keep me untouched"',
    '\t\t"DOTA_VAC_Warning_Header_Solo"\t\t"Valve Anti-Cheat was unable to verify that your machine is secure. Failure to fix this may result in the inability to play online."',
    '\t\t"DOTA_VAC_Verification_Header_Solo"\t"Unable to join matchmaking because an issue with your computer is blocking the VAC system."',
    '\t\t"DOTA_Trailing_Key"\t"Still here"',
    '\t}',
    '}'
  ].join('\r\n')

  const { content, patchedKeys } = patchVacWarningLocalization(sample)
  assert.deepEqual(patchedKeys, ['DOTA_VAC_Warning_Header_Solo', 'DOTA_VAC_Verification_Header_Solo'])
  assert.ok(content.startsWith('\uFEFF"lang"\r\n'), 'must preserve UTF-8 BOM and CRLF')
  assert.ok(content.includes('"DOTA_Other_Key"\t"Keep me untouched"'))
  assert.ok(content.includes('"DOTA_Trailing_Key"\t"Still here"'))
  assert.ok(content.includes('open SkinForge, and click Apply'))
  assert.ok(!content.includes('Valve Anti-Cheat was unable to verify'))
})

test('patchVacWarningLocalization is a no-op when target keys are absent', () => {
  const sample = '"lang"\n{\n\t"Tokens"\n\t{\n\t\t"Other"\t"Value"\n\t}\n}\n'
  const { content, patchedKeys } = patchVacWarningLocalization(sample)
  assert.deepEqual(patchedKeys, [])
  assert.equal(content, sample)
})

test('detectDotaLanguage reads Steam appmanifest_570.acf and falls back to english', (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'skinforge-lang-'))
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))

  const dotaGameDir = path.join(tempRoot, 'common', 'dota 2 beta', 'game')
  fs.mkdirSync(dotaGameDir, { recursive: true })

  assert.equal(detectDotaLanguage(dotaGameDir), 'english')

  fs.writeFileSync(
    path.join(tempRoot, 'appmanifest_570.acf'),
    '"AppState"\n{\n\t"UserConfig"\n\t{\n\t\t"language"\t\t"russian"\n\t}\n}\n',
    'utf-8'
  )
  assert.equal(detectDotaLanguage(dotaGameDir), 'russian')
})
