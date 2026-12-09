import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { getAppRoot, getAssetsPath, getDataPath } from '../src/main/services/app/appPaths'
import { readAbilityIconModifiers } from '../src/main/services/assets/abilityIconResolver'
import { loadIndex, packVpk, readEntry } from '../src/main/services/dota/vpkService'
import { getNode, getString, parseVdf } from '../src/main/services/modifier/vdf'
import { readItemsSection } from '../src/main/services/modifier/itemBlocks'
import { buildSchema } from '../src/main/services/modifier/schema'
import { compileItemsGame } from '../src/main/services/modifier/compile'
import { buildSelectionPack } from '../src/main/services/pipeline/selectionBuilder'
import { stageSelectionAssets } from '../src/main/services/pipeline/stageSelectionAssets'

const schemaPath = 'scripts/items/items_game.txt'
const cape = 'models/stock_cape.vmdl_c'
const adultCape = 'models/adult_cape.vmdl_c'
const overlayAsset = 'materials/persona_overlay.vmat_c'

const stockSchema = `"items_game" { "items" {
  "10" { "name" "Stock Cape" "prefab" "default_item" "item_slot" "back"
    "used_by_heroes" { "invoker" "1" } "model_player" "models/stock_cape.vmdl" }
  "11" { "name" "Stock Persona Selector" "prefab" "default_item" "item_slot" "persona_selector"
    "used_by_heroes" { "invoker" "1" } }
  "20" { "name" "Persona Selector" "prefab" "wearable" "item_slot" "persona_selector"
    "used_by_heroes" { "invoker" "1" } }
  "30" { "name" "Adult Cape" "prefab" "wearable" "item_slot" "back"
    "used_by_heroes" { "invoker" "1" } "model_player" "models/adult_cape.vmdl"
    "additional_wearable" "models/adult_attachment.vmdl" }
} }`

test('packs persona overlay assets, neutralizes adult wearables, and applies the user icon last', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skinforge-selection-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const source = path.join(root, 'assets')
  const group = path.join(source, 'test-persona')
  const dota = path.join(root, 'dota')
  fs.mkdirSync(path.join(group, 'materials'), { recursive: true })
  fs.mkdirSync(path.join(source, '_global'))
  fs.mkdirSync(dota)
  fs.writeFileSync(path.join(group, overlayAsset), 'persona material bytes')
  fs.writeFileSync(
    path.join(group, 'items_patch.txt'),
    `"items_game" { "items" {
    "10" { "model_player" "models/stock_cape.vmdl" "visuals" {
      "asset_modifier" { "type" "ability_icon" "asset" "test_spell" "modifier" "overlay_icon" }
    } }
  } }`
  )

  const fixtureFiles = new Map([
    [getDataPath('heroes_armory.json'), { invoker: { slots: [{ slot: 'persona', mods: [{ id: 20, name: 'Test Persona' }] }] } }],
    [getDataPath('other_armory.json'), {}],
    [
      getDataPath('cosmetic-assets.json'),
      {
        reconnectRules: [],
        setExcludedItems: {},
        items: {
          20: {
            name: 'Test Persona',
            hero: 'invoker',
            group: 'test-persona',
            files: [overlayAsset],
            patch: 'items_patch.txt',
            basePatchIds: ['10']
          }
        }
      }
    ],
    [getAssetsPath('ability-icons.json'), { icons: ['spellicons/user_icon'] }]
  ])
  const stateDir = path.join(getAppRoot(), '.state')
  const readFile = fs.readFileSync
  const writeFile = fs.writeFileSync
  const mkdir = fs.mkdirSync
  // Use the real build and VPK code with synthetic manifests and a private drift baseline.
  t.mock.method(fs, 'readFileSync', (file: unknown, ...args: unknown[]) => {
    if (typeof file === 'string') {
      if (fixtureFiles.has(file)) return JSON.stringify(fixtureFiles.get(file))
      if (file === path.join(stateDir, 'itemsgame_baseline.json')) file = path.join(root, 'itemsgame_baseline.json')
    }
    return Reflect.apply(readFile, fs, [file, ...args])
  })
  t.mock.method(fs, 'writeFileSync', (file: unknown, ...args: unknown[]) =>
    Reflect.apply(writeFile, fs, [
      file === path.join(stateDir, 'itemsgame_baseline.json') ? path.join(root, 'itemsgame_baseline.json') : file,
      ...args
    ])
  )
  t.mock.method(fs, 'mkdirSync', (dir: unknown, ...args: unknown[]) => Reflect.apply(mkdir, fs, [dir === stateDir ? root : dir, ...args]))
  const previousSource = process.env.SKINFORGE_ASSET_SOURCE
  process.env.SKINFORGE_ASSET_SOURCE = source
  t.after(() => {
    if (previousSource === undefined) delete process.env.SKINFORGE_ASSET_SOURCE
    else process.env.SKINFORGE_ASSET_SOURCE = previousSource
  })
  t.mock.method(globalThis, 'fetch', () => assert.fail('fixture must build offline'))

  assert.equal(
    packVpk(
      [
        { vpkPath: schemaPath, source: Buffer.from(stockSchema) },
        { vpkPath: cape, source: Buffer.from('stock cape bytes') },
        {
          vpkPath: 'scripts/npc/heroes/npc_dota_hero_invoker.txt',
          source: Buffer.from('"DOTAHeroes" { "npc_dota_hero_invoker" { "Ability1" "test_spell" } }')
        },
        { vpkPath: 'panorama/images/spellicons/user_icon_png.vtex_c', source: Buffer.from('user icon bytes') }
      ],
      path.join(dota, 'pak01_dir.vpk')
    ).ok,
    true
  )

  const result = await buildSelectionPack({
    dotaGameDir: root,
    outDir: path.join(root, 'output'),
    picks: [{ hero: 'invoker', slot: 'persona', item: 'Test Persona' }],
    abilityIcons: { invoker: { test_spell: 'user_icon' } }
  })
  const packed = loadIndex(result.dirVpk)
  assert.ok(packed)
  assert.deepEqual([...packed.entries.keys()].sort(), [overlayAsset, adultCape, schemaPath].sort())
  assert.deepEqual(readEntry(packed, overlayAsset), Buffer.from('persona material bytes'))
  assert.deepEqual(readEntry(packed, adultCape), Buffer.from('stock cape bytes'))

  const schemaBytes = readEntry(packed, schemaPath)
  assert.ok(schemaBytes)
  const schema = schemaBytes.toString('utf8')
  const { blocks } = readItemsSection(schema)
  function readItem(id: string) {
    const span = blocks.get(id)
    assert.ok(span, `missing packed item ${id}`)
    return parseVdf(schema.slice(span.start, span.end)).root
  }
  const adult = readItem('30')
  assert.equal(getString(adult, 'additional_wearable'), undefined)
  assert.equal(getString(getNode(adult, 'visuals'), 'skip_model_combine'), '1')
  assert.deepEqual(
    readAbilityIconModifiers(getNode(adult, 'visuals')).map(({ icon }) => icon),
    ['overlay_icon']
  )
  assert.deepEqual(
    readAbilityIconModifiers(getNode(readItem('10'), 'visuals')).map(({ icon }) => icon),
    ['user_icon'],
    result.report.warnings.join('\n')
  )
  assert.deepEqual(result.report.overlays, [{ id: '20', hero: 'invoker', name: 'Test Persona' }])
  assert.deepEqual(result.report.overlayMissing, [])
  assert.deepEqual(result.report.skipped, [])
  assert.deepEqual(result.report.warnings, [])
  assert.deepEqual(result.report.validation, { ok: true, errors: [] })
  assert.equal(result.patchBlocks, 3)
  assert.equal(result.report.patchedCount, result.patchBlocks)
})

test('stageSelectionAssets skips base model overwrite when entity_model references base model animations', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skinforge-tiny-anim-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dota = path.join(root, 'dota')
  fs.mkdirSync(dota)
  const vpkPath = path.join(dota, 'pak01_dir.vpk')

  const tinySchema = `"items_game" { "items" {
    "493" { "name" "Tiny's Head" "prefab" "default_item" "item_slot" "head"
      "used_by_heroes" { "npc_dota_hero_tiny" "1" } "model_player" "models/heroes/tiny_01/tiny_01_head.vmdl" }
    "498" { "name" "Tiny's Shoulder" "prefab" "default_item" "item_slot" "shoulder"
      "used_by_heroes" { "npc_dota_hero_tiny" "1" } }
    "499" { "name" "Tiny's Belt" "prefab" "default_item" "item_slot" "belt"
      "used_by_heroes" { "npc_dota_hero_tiny" "1" } }
    "13553" { "name" "Tiny Scarlet Quarry" "prefab" "wearable" "item_slot" "shoulder"
      "used_by_heroes" { "npc_dota_hero_tiny" "1" }
      "visuals" { "asset_modifier" {
        "type" "entity_model" "asset" "npc_dota_hero_tiny_variant_0"
        "modifier" "models/items/tiny/scarlet_quarry/scarlet_quarry01.vmdl"
      } } }
    "13564" { "name" "Majesty Cobble" "prefab" "wearable" "item_slot" "belt"
      "used_by_heroes" { "npc_dota_hero_tiny" "1" }
      "visuals" { "asset_modifier" {
        "type" "entity_model" "asset" "npc_dota_hero_tiny_variant_1"
        "modifier" "models/items/tiny/tiny_prestige/tiny_prestige_lvl_02.vmdl"
      } } }
  } }`

  assert.equal(
    packVpk(
      [
        { vpkPath: schemaPath, source: Buffer.from(tinySchema) },
        {
          vpkPath: 'models/items/tiny/scarlet_quarry/scarlet_quarry01.vmdl_c',
          source: Buffer.from('VMDL\0models/heroes/tiny/tiny_01/tiny_01.vmdl\0')
        },
        {
          vpkPath: 'models/items/tiny/tiny_prestige/tiny_prestige_lvl_02.vmdl_c',
          source: Buffer.from('VMDL\0self-contained-animations\0')
        }
      ],
      vpkPath
    ).ok,
    true
  )

  const vpkIndex = loadIndex(vpkPath)!
  const schema = buildSchema(tinySchema)
  const compiled = compileItemsGame(tinySchema, {
    tiny: { shoulder: 'Tiny Scarlet Quarry', belt: 'Majesty Cobble' }
  })
  const warnings: string[] = []
  const staged = await stageSelectionAssets({
    dotaGameDir: root,
    dotaVpk: vpkPath,
    dotaVpkIndex: vpkIndex,
    baseText: tinySchema,
    schema,
    manifest: { items: {} },
    compiled,
    selection: {
      equipped: {},
      customizations: {},
      unresolved: [],
      resolvedIds: new Set([13553, 13564]),
      itemStylesMap: new Map(),
      prismaticColorsMap: new Map(),
      overlayPicks: [],
      resolvedPickEntries: []
    },
    personaSlotsOnlyIds: new Set(),
    warnings
  })

  // Self-referencing override must NOT overwrite `tiny_01.vmdl_c` (would break Tiny's animations).
  assert.equal(staged.stagedEntries.has('models/heroes/tiny/tiny_01/tiny_01.vmdl_c'), false)
  // Self-contained override (no base-model animation reference) IS staged normally.
  assert.equal(staged.stagedEntries.has('models/heroes/tiny/tiny_02/tiny_02.vmdl_c'), true)
  assert.equal(staged.modelOverrides, 1)
})
