import assert from 'node:assert/strict'
import { test } from 'node:test'
import './helpers/loadCatalog'
import { getRawHeroEntry } from '../src/shared/armory/armoryCatalog'
import { applyOverlay, loadManifestFresh, type CosmeticAssetsManifest } from '../src/main/services/assets/cosmeticAssets'
import type { AppliedPatch } from '../src/main/services/modifier/compile'
import { getString, parseVdf } from '../src/main/services/modifier/vdf'
import { applyItemBlocks, readItemsSection } from '../src/main/services/pipeline/itemsGamePatcher'
import { sameSetOverlaySlots, stripReplacedBodyWearableModel } from '../src/main/services/pipeline/passes/overlayCleanup'

function makeSchema(blocks: Record<string, string>): string {
  const entries = Object.entries(blocks)
    .map(([id, body]) => `\t\t"${id}"\n\t\t{\n${body}\n\t\t}`)
    .join('\n')
  return `"items_game"\n{\n\t"items"\n\t{\n${entries}\n\t}\n}\n`
}

test('stripReplacedBodyWearableModel removes model_player when overlay replaces root body without a patch', () => {
  const schema = makeSchema({
    '639':
      '\t\t\t"name"\t\t"Io\'s Head"\n\t\t\t"model_player"\t\t"models/items/io/io_calavera/io_calavera.vmdl"\n\t\t\t"visuals"\n\t\t\t{\n\t\t\t\t"skip_model_combine"\t\t"1"\n\t\t\t}'
  })
  const applied: AppliedPatch[] = [{ hero: 'wisp', slot: 'head', itemName: 'Altar Ball', targetId: '639', reason: 'requested', style: 0 }]
  const manifest: CosmeticAssetsManifest = {
    items: {
      '23768': {
        name: 'Altar Ball',
        hero: 'wisp',
        group: 'wisp',
        files: [],
        valveCopies: [{ src: 'models/items/io/io_calavera/io_calavera.vmdl_c', dst: 'models/heroes/wisp/wisp.vmdl_c' }]
      }
    }
  }
  const staged = new Map([['models/heroes/wisp/wisp.vmdl_c', { vpkPath: 'models/heroes/wisp/wisp.vmdl_c', source: Buffer.alloc(4) }]])
  const res = stripReplacedBodyWearableModel(schema, applied, [{ hero: 'wisp', slot: 'head', id: 23768 }], manifest, staged)
  assert.deepEqual(res.targets, ['639'])
  const span = readItemsSection(res.content).blocks.get('639')!
  const root = parseVdf(res.content.slice(span.start, span.end)).root
  assert.equal(getString(root, 'model_player'), undefined)
})

test('sameSetOverlaySlots includes same-bundle companion pieces and excludes unrelated picks', () => {
  const manifest: CosmeticAssetsManifest = {
    items: {
      '7756': { name: 'Feast of Abscession', hero: 'pudge', group: 'pudge', patch: 'items_patch.txt', files: [] },
      '9662': { name: 'Phantom Advent', hero: 'spectre', group: 'spectre', patch: 'items_patch.txt', files: [] }
    }
  }
  const slots = sameSetOverlaySlots(
    [
      { hero: 'pudge', slot: 'hero_base', id: 7756 },
      { hero: 'spectre', slot: 'head', id: 9662 }
    ],
    [
      { hero: 'pudge', slot: 'hero_base', id: 7756 },
      { hero: 'pudge', slot: 'back', id: 29687 },
      { hero: 'pudge', slot: 'weapon', id: 4007 },
      { hero: 'spectre', slot: 'head', id: 9662 },
      { hero: 'spectre', slot: 'belt', id: 12314 },
      { hero: 'spectre', slot: 'shoulder', id: 9663 },
      { hero: 'spectre', slot: 'weapon', id: 12312 }
    ],
    manifest
  )
  assert.equal(slots.has('pudge/back'), true)
  assert.equal(slots.has('pudge/weapon'), false)
  assert.equal(slots.has('spectre/belt'), true)
  assert.equal(slots.has('spectre/shoulder'), true)
  assert.equal(slots.has('spectre/weapon'), true)
})

test('sameSetOverlaySlots resolves canonical hero names for aliased armory entries', () => {
  const windrunnerSet = getRawHeroEntry('windrunner')?.sets?.find((s) => s.items.length >= 2)
  assert.ok(windrunnerSet, 'expected a multi-piece windrunner set')
  const [primary, companion] = windrunnerSet.items
  const manifest: CosmeticAssetsManifest = {
    items: {
      [String(primary.id)]: { name: windrunnerSet.name, hero: 'windrunner', group: 'windrunner', patch: 'items_patch.txt', files: [] }
    }
  }
  const slots = sameSetOverlaySlots(
    [{ hero: 'windrunner', slot: primary.slot, id: primary.id }],
    [
      { hero: 'windrunner', slot: primary.slot, id: primary.id },
      { hero: 'windrunner', slot: companion.slot, id: companion.id }
    ],
    manifest
  )
  assert.equal(slots.has(`windrunner/${companion.slot}`), true)
})

test('sameSetOverlaySlots excludes separate sets that reuse an Arcana base item (e.g. King Kringle)', () => {
  const manifest: CosmeticAssetsManifest = {
    items: {
      '13456': { name: 'Crown of the One True King', hero: 'wraith_king', group: 'wraith_king', patch: 'items_patch.txt', files: [] }
    }
  }
  const slots = sameSetOverlaySlots(
    [{ hero: 'wraith_king', slot: 'head', id: 13456 }],
    [
      { hero: 'wraith_king', slot: 'head', id: 13456 },
      { hero: 'wraith_king', slot: 'arms', id: 24202 },
      { hero: 'wraith_king', slot: 'armor', id: 24229 },
      { hero: 'wraith_king', slot: 'back', id: 24230 },
      { hero: 'wraith_king', slot: 'shoulder', id: 24282 },
      { hero: 'wraith_king', slot: 'weapon', id: 24300 }
    ],
    manifest
  )
  assert.equal(slots.size, 0)
})

test('applyItemBlocks emits valid keyed VDF for newly added item IDs and deduplicates inputs', () => {
  const base = makeSchema({
    '100': '\t\t\t"name"\t\t"Existing"'
  })
  const { text, stats } = applyItemBlocks(
    base,
    [
      ['100', '{\n\t\t\t"name"\t\t"First"\n\t\t}'],
      ['100', '{\n\t\t\t"name"\t\t"Updated"\n\t\t}'],
      ['99999', '{\n\t\t\t"name"\t\t"Brand New"\n\t\t}']
    ],
    { sanitize: false }
  )
  assert.deepEqual(stats.applied, ['100'])
  assert.deepEqual(stats.added, ['99999'])
  const section = readItemsSection(text)
  const existingSpan = section.blocks.get('100')!
  const addedSpan = section.blocks.get('99999')!
  assert.equal(getString(parseVdf(text.slice(existingSpan.start, existingSpan.end)).root, 'name'), 'Updated')
  assert.equal(getString(parseVdf(text.slice(addedSpan.start, addedSpan.end)).root, 'name'), 'Brand New')
})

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
