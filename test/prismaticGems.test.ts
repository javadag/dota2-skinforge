import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  findPrismaticGemByHex,
  getPrismaticConfigById,
  getPrismaticConfigByName,
  hexToRgb,
  normalizeHexColor,
  OFFICIAL_PRISMATIC_GEMS,
  rgbToHex,
  supportsPrismaticColor,
  TERRORBLADE_DEFAULT_PRISMATIC_HEX
} from '../src/shared/armory/prismaticGems'
import { dropStaleStyles, type HeroCustomizationsMap } from '../src/shared/armory/customization'
import type { VpkIndex, VpkPackEntry } from '../src/main/services/dota/vpkService'
import { recolorPrismaticAssets } from '../src/main/services/pipeline/passes/recolorPrismaticAssets'

test('OFFICIAL_PRISMATIC_GEMS contains all 42 unique official Valve gems with valid hex codes', () => {
  assert.equal(OFFICIAL_PRISMATIC_GEMS.length, 42)
  const ids = new Set<string>()
  for (const gem of OFFICIAL_PRISMATIC_GEMS) {
    assert.ok(!ids.has(gem.id), `duplicate gem id ${gem.id}`)
    ids.add(gem.id)
    assert.match(gem.hex, /^#[0-9A-F]{6}$/, `invalid hex for ${gem.name}: ${gem.hex}`)
    assert.ok(gem.name.length > 0)
  }
  assert.equal(OFFICIAL_PRISMATIC_GEMS[0].hex, TERRORBLADE_DEFAULT_PRISMATIC_HEX)
  assert.equal(OFFICIAL_PRISMATIC_GEMS[0].name, "Reflection's Shade")
})

test('prismatic color helpers normalize, convert, and resolve Terrorblade Arcana cleanly', () => {
  assert.equal(normalizeHexColor('ff3c28'), '#FF3C28')
  assert.equal(normalizeHexColor('  #a1ff59 '), '#A1FF59')
  assert.equal(normalizeHexColor('#123'), null)
  assert.equal(normalizeHexColor('zzzzzz'), null)
  assert.equal(normalizeHexColor(undefined), null)

  assert.deepEqual(hexToRgb('#FF3C28'), [255, 60, 40])
  assert.deepEqual(hexToRgb('#060606'), [6, 6, 6])
  assert.equal(rgbToHex(161, 255, 89), '#A1FF59')
  assert.equal(rgbToHex(-10, 300, 12.6), '#00FF0D')

  assert.equal(findPrismaticGemByHex('#dcf2ff')?.name, "Creator's Light")
  assert.equal(findPrismaticGemByHex('#123456'), undefined)

  assert.equal(supportsPrismaticColor('Fractal Horns of Inner Abysm'), true)
  assert.equal(supportsPrismaticColor('Chasm of the Broken Code Helm'), false)
  assert.equal(getPrismaticConfigByName('Fractal Horns of Inner Abysm')?.itemId, 5957)
  assert.equal(getPrismaticConfigById(5957)?.defaultHex, '#FF3C28')
})

test('dropStaleStyles clears prismaticColor when hero_base changes and preserves it otherwise', () => {
  const cust: HeroCustomizationsMap = {
    terrorblade: { hero_base: { prismaticColor: '#A1FF59' } }
  }
  const sameBase = dropStaleStyles(
    cust,
    'terrorblade',
    { hero_base: 'Fractal Horns of Inner Abysm', head: 'Chasm of the Broken Code Helm' },
    { hero_base: 'Fractal Horns of Inner Abysm', head: "Marauder's Crown" }
  )
  assert.equal(sameBase.terrorblade?.hero_base?.prismaticColor, '#A1FF59')

  const removedBase = dropStaleStyles(cust, 'terrorblade', { hero_base: 'Fractal Horns of Inner Abysm' }, {})
  assert.equal(removedBase.terrorblade?.hero_base, undefined)
})

test('recolorPrismaticAssets no-ops for non-prismatic picks and warns gracefully when tool is missing', async () => {
  const emptyVpk = { entries: new Map(), dirPath: '' } as unknown as VpkIndex
  const staged = new Map<string, VpkPackEntry>()
  const warnings: string[] = []

  const skipped = await recolorPrismaticAssets({
    resolvedIds: new Set([14340]),
    prismaticColors: new Map(),
    stagedEntries: staged,
    stock: emptyVpk,
    warnings
  })
  assert.equal(skipped.applied, false)
  assert.equal(warnings.length, 0)

  const missingTool = path.join(tmpdir(), `missing-wearable-merger-${Date.now()}.exe`)
  assert.equal(fs.existsSync(missingTool), false)
  const fallback = await recolorPrismaticAssets({
    resolvedIds: new Set([5957]),
    prismaticColors: new Map([[5957, '#A1FF59']]),
    stagedEntries: staged,
    stock: emptyVpk,
    warnings,
    toolPath: missingTool
  })
  assert.equal(fallback.applied, false)
  assert.equal(fallback.hex, '#A1FF59')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /wearable-merger\.exe not found/)
})
