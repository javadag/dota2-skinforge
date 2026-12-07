import './helpers/loadCatalog'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { clearAssetCache, getAssetCacheStats } from '../src/main/services/assets/assetCacheStats'
import { searchGlobalArmory } from '../src/shared/armory/globalSearch'
import { computeLoadoutSignature } from '../src/renderer/state/slices/loadoutSignature'
import { listCategories, listHeroes } from '../src/shared/armory/armoryCatalog'
import { createTestStore } from './helpers/loadoutStoreFixture'

test('computeLoadoutSignature is deterministic and tracks slots, customizations, and ability icons', () => {
  const sigA = computeLoadoutSignature(
    { drow_ranger: { back: 'Tyrian Silent Wake', head: 'Mask' }, antimage: { weapon: 'Blades' } },
    { drow_ranger: 'default', antimage: 'default' },
    { drow_ranger: { back: { style: 1 } } },
    { drow_ranger: { drow_ranger_wave_of_silence: 'axe_berserkers_call' } }
  )
  const sigB = computeLoadoutSignature(
    { antimage: { weapon: 'Blades' }, drow_ranger: { head: 'Mask', back: 'Tyrian Silent Wake' } },
    { antimage: 'default', drow_ranger: 'default' },
    { drow_ranger: { back: { style: 1 } } },
    { drow_ranger: { drow_ranger_wave_of_silence: 'axe_berserkers_call' } }
  )
  assert.equal(sigA, sigB)

  const sigChangedColor = computeLoadoutSignature(
    { antimage: { weapon: 'Blades' }, drow_ranger: { head: 'Mask', back: 'Tyrian Silent Wake' } },
    { antimage: 'default', drow_ranger: 'default' },
    { drow_ranger: { back: { style: 1, prismaticColor: '#00ff88' } } },
    { drow_ranger: { drow_ranger_wave_of_silence: 'axe_berserkers_call' } }
  )
  assert.notEqual(sigA, sigChangedColor)
})

test('favorite heroes persist across store reloads', (t) => {
  const reopen = createTestStore(t)
  const state = reopen()
  state().toggleFavoriteHero('juggernaut')
  state().toggleFavoriteHero('pudge')
  assert.deepEqual(reopen()().favoriteHeroes, ['juggernaut', 'pudge'])

  state().toggleFavoriteHero('juggernaut')
  assert.deepEqual(reopen()().favoriteHeroes, ['pudge'])
})

test('searchGlobalArmory finds heroes, sets, and cosmetics within limit', () => {
  const heroes = listHeroes()
  const categories = listCategories()

  const juggResults = searchGlobalArmory('juggernaut', heroes, categories, 15)
  assert.ok(juggResults.length > 0 && juggResults.length <= 15)
  assert.equal(juggResults[0].kind, 'entry')
  assert.equal(juggResults[0].entry.tag, 'juggernaut')

  const itemResults = searchGlobalArmory('Bladeform Legacy', heroes, categories, 10)
  assert.ok(itemResults.some((r) => r.kind === 'item' && r.entry.tag === 'juggernaut'))
})

test('getAssetCacheStats measures cached packages and clearAssetCache removes them', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skinforge-asset-cache-'))
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }))

  assert.deepEqual(await getAssetCacheStats(tempDir), { count: 0, sizeBytes: 0, formattedSize: '0 B' })

  fs.mkdirSync(path.join(tempDir, 'arcana_tb'), { recursive: true })
  fs.mkdirSync(path.join(tempDir, 'persona_am'), { recursive: true })
  fs.writeFileSync(path.join(tempDir, 'arcana_tb', 'model.vmdl_c'), Buffer.alloc(2048))
  fs.writeFileSync(path.join(tempDir, 'persona_am', 'mesh.vmesh_c'), Buffer.alloc(1024))

  const stats = await getAssetCacheStats(tempDir)
  assert.equal(stats.count, 2)
  assert.equal(stats.sizeBytes, 3072)
  assert.equal(stats.formattedSize, '3.0 KB')

  assert.equal(await clearAssetCache(tempDir), true)
  assert.deepEqual(await getAssetCacheStats(tempDir), { count: 0, sizeBytes: 0, formattedSize: '0 B' })
})
