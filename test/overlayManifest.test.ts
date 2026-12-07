import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadManifestFresh, type CosmeticAssetsManifest, applyOverlay } from '../src/main/services/assets/cosmeticAssets'

test('Monkey King Arcana styles 1-3 override the base body material and refits target default slot models', () => {
  const manifest = loadManifestFresh()
  const mk = manifest.items['9050']
  assert.ok(mk, 'expected Great Sage Reckoning (9050) in cosmetic-assets.json')

  for (const style of ['1', '2', '3'] as const) {
    const styleEntry = mk.styles?.[style]
    assert.ok(styleEntry, `expected style ${style} on Monkey King Arcana`)
    assert.equal(styleEntry.patch, `styles/${style}/items_patch.txt`)
    assert.ok(
      styleEntry.valveCopies?.some(
        (vc) =>
          vc.src === `materials/models/heroes/monkey_king/monkey_king_arcana_style${style}.vmat_c` &&
          vc.dst === 'skinforge/materials/monkey_king/base/monkey_king_arcana_skinforge.vmat_c'
      ),
      `expected style ${style} to override base body material`
    )
  }

  for (const [id, expectedDst] of [
    ['13008', 'models/heroes/monkey_king/monkey_king_armor.vmdl_c'],
    ['13544', 'models/heroes/monkey_king/monkey_king_hair.vmdl_c'],
    ['13545', 'models/heroes/monkey_king/monkey_king_shoulders.vmdl_c'],
    ['13546', 'models/heroes/monkey_king/monkey_king_base_weapon.vmdl_c'],
    ['31421', 'models/heroes/monkey_king/monkey_king_armor.vmdl_c'],
    ['31422', 'models/heroes/monkey_king/monkey_king_hair.vmdl_c'],
    ['31423', 'models/heroes/monkey_king/monkey_king_shoulders.vmdl_c']
  ] as const) {
    const refit = mk.refits?.[id]
    assert.ok(refit, `expected refit ${id}`)
    assert.ok(
      refit.aliases?.some((a) => a.dst === expectedDst),
      `expected refit ${id} to alias onto default slot model ${expectedDst}`
    )
  }
})

test('applyOverlay only populates refitPatchIds when a companion refit declares patchIds', () => {
  const manifest: CosmeticAssetsManifest = {
    items: {
      '9050': {
        name: "Great Sage's Reckoning",
        hero: 'monkey_king',
        group: 'monkey_king',
        basePatchIds: ['594', '825'],
        files: [],
        refits: {
          '13544': { name: 'Mask of the Demon Trickster', slot: 'head', files: [] },
          '99999': { name: 'Custom Patched Refit', slot: 'armor', files: [], patchIds: ['608'] }
        }
      }
    }
  }
  const withoutPatchIds = applyOverlay([9050, 13544], { manifest })
  assert.equal(withoutPatchIds.refitSlots.has('monkey_king/head'), true)
  assert.equal(withoutPatchIds.refitPatchIds.size, 0)

  const withPatchIds = applyOverlay([9050, 99999], { manifest })
  assert.equal(withPatchIds.refitSlots.has('monkey_king/armor'), true)
  assert.equal(withPatchIds.refitPatchIds.has('608'), true)
})

test('Terrorblade Arcana particle-only refits omit slot so head model swaps override horns_arcana', () => {
  const manifest = loadManifestFresh()
  const tb = manifest.items['5957']
  assert.ok(tb, 'expected Fractal Horns of Inner Abysm (5957) in cosmetic-assets.json')
  for (const [id, refit] of Object.entries(tb.refits ?? {})) {
    assert.equal(refit.slot, undefined, `Terrorblade refit ${id} should not claim a model slot`)
  }
  const applied = applyOverlay([5957, 14340], { manifest })
  assert.equal(applied.refitSlots.has('terrorblade/head'), false)
})
