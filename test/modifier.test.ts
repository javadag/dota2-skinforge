import test from 'node:test'
import assert from 'node:assert/strict'
import { HERO_BASE_MODELS, baseModelForHero, baseVariantModelForHero } from '../src/main/services/modifier/heroBaseModels'
import { compileItemsGame } from '../src/main/services/modifier/compile'
import { readItemsSection } from '../src/main/services/modifier/itemBlocks'
import { parseVdf } from '../src/main/services/modifier/vdf'
import { applyMergedWearable } from '../src/main/services/pipeline/passes/applyMergedWearable'

test('HERO_BASE_MODELS maps official heroes and provides predictable convention fallback', () => {
  assert.equal(HERO_BASE_MODELS['antimage'], 'models/heroes/antimage/antimage.vmdl')
  assert.equal(HERO_BASE_MODELS['nevermore'], 'models/heroes/shadow_fiend/shadow_fiend.vmdl')
  assert.equal(baseModelForHero('pudge'), 'models/heroes/pudge/pudge.vmdl')
  assert.equal(baseModelForHero('legion_commander'), 'models/heroes/legion_commander/legion_commander.vmdl')
  assert.equal(baseModelForHero('custom_hero'), 'models/heroes/custom_hero/custom_hero.vmdl')
})

test('ancient and tormentor picks promote the selected item to baseitem when Valve ships no default', () => {
  const source = `"items_game"
{
  "items"
  {
    "34471"
    {
      "name" "Ancient Mainspring Ticker"
      "prefab" "ancient"
      "expiration_date" "2026-02-07"
      "model_player" "models/props_carnival/carnival_ancient/mesh/carnival_ancient.vmdl"
      "visuals"
      {
        "skip_model_combine" "1"
        "asset_modifier"
        {
          "type" "entity_clientside_model"
          "asset" "npc_dota_goodguys_fort"
          "modifier" "models/props_carnival/carnival_ancient/mesh/carnival_ancient.vmdl"
          "style" "0"
        }
      }
    }
    "29588"
    {
      "name" "Frostivus 2024 Tormentor"
      "prefab" "tormentor"
      "visuals"
      {
        "styles"
        {
          "0" { "name" "Style 0" }
          "1" { "name" "Style 1" "skin" "1" }
        }
      }
    }
  }
}`
  const res = compileItemsGame(
    source,
    {
      ancient: { effect: 'Ancient Mainspring Ticker' },
      tormentor: { effect: 'Frostivus 2024 Tormentor' }
    },
    { tormentor: { effect: { style: 1 } } }
  )

  assert.equal(res.report.validation.ok, true)
  assert.deepEqual(res.report.warnings, [])
  assert.deepEqual(res.report.skipped, [])
  assert.equal(res.report.modelSwaps.length, 0)
  assert.equal(res.report.applied.length, 2)
  assert.match(res.content, /"34471"[\s\S]*"baseitem"\s+"1"/)
  assert.doesNotMatch(res.content, /"expiration_date"/)
  assert.match(res.content, /"29588"[\s\S]*"baseitem"\s+"1"/)
  assert.match(res.content, /"29588"[\s\S]*"skin"\s+"1"/)
})

test('compileItemsGame strips sibling stock-model refits when the target slot is model-swapped', () => {
  const source = `"items_game"
{
  "items"
  {
    "274"
    {
      "name" "Slardar Fin"
      "prefab" "default_item"
      "item_slot" "back"
      "model_player" "models/heroes/slardar/slardar_back.vmdl"
      "used_by_heroes" { "npc_dota_hero_slardar" "1" }
    }
    "275"
    {
      "name" "Slardar Head"
      "prefab" "default_item"
      "item_slot" "head"
      "used_by_heroes" { "npc_dota_hero_slardar" "1" }
    }
    "13575"
    {
      "name" "Crimson First of the Flood"
      "prefab" "wearable"
      "item_slot" "back"
      "model_player" "models/items/slardar/slardar_ti9_immortal_back/slardar_ti9_immortal_back.vmdl"
      "used_by_heroes" { "npc_dota_hero_slardar" "1" }
      "visuals"
      {
        "skip_model_combine" "1"
        "skin" "1"
      }
    }
    "13814"
    {
      "name" "Fin of the First Spear"
      "prefab" "wearable"
      "item_slot" "head"
      "model_player" "models/items/slardar/slardar_ti10_immortal_head/slardar_ti10_immortal_head.vmdl"
      "used_by_heroes" { "npc_dota_hero_slardar" "1" }
      "visuals"
      {
        "skip_model_combine" "1"
        "asset_modifier"
        {
          "type" "model"
          "asset" "models/heroes/slardar/slardar_back.vmdl"
          "modifier" "models/items/slardar/slardar_ti10_immortal_head/slardar_ti10_immortal_head_back_refit.vmdl"
        }
      }
    }
  }
}`

  // When back is model-swapped, the head's stock-back refit must be stripped so it cannot hijack Crimson First of the Flood.
  const both = compileItemsGame(source, {
    slardar: { back: 'Crimson First of the Flood', head: 'Fin of the First Spear' }
  })
  assert.equal(both.report.validation.ok, true)
  assert.equal(both.report.modelSwaps.length, 1)
  const bothHead = readItemsSection(both.content).blocks.get('275')!
  assert.doesNotMatch(both.content.slice(bothHead.start, bothHead.end), /slardar_ti10_immortal_head_back_refit\.vmdl/)

  // When back is NOT swapped, the head's stock-back refit stays intact.
  const headOnly = compileItemsGame(source, {
    slardar: { head: 'Fin of the First Spear' }
  })
  assert.equal(headOnly.report.validation.ok, true)
  const headOnlyBlock = readItemsSection(headOnly.content).blocks.get('275')!
  assert.match(headOnly.content.slice(headOnlyBlock.start, headOnlyBlock.end), /slardar_ti10_immortal_head_back_refit\.vmdl/)
})

test('compileItemsGame swaps and carries alternate-form model_playerN keys for Night Stalker and Tiny', () => {
  const source = `"items_game"
{
  "items"
  {
    "337"
    {
      "name" "Nightstalker's Wings"
      "prefab" "default_item"
      "item_slot" "back"
      "model_player" "models/heroes/nightstalker/nightstalker_wings.vmdl"
      "model_player1" "models/heroes/nightstalker/nightstalker_wings_night.vmdl"
      "used_by_heroes" { "npc_dota_hero_night_stalker" "1" }
    }
    "8661"
    {
      "name" "Nightstalker's Head"
      "prefab" "default_item"
      "item_slot" "head"
      "used_by_heroes" { "npc_dota_hero_night_stalker" "1" }
    }
    "5086"
    {
      "name" "Span of Black Nihility"
      "prefab" "wearable"
      "item_slot" "back"
      "model_player" "models/items/nightstalker/black_nihility/black_nihility_back.vmdl"
      "model_player1" "models/items/nightstalker/black_nihility/black_nihility_night_back.vmdl"
      "used_by_heroes" { "npc_dota_hero_night_stalker" "1" }
    }
    "5088"
    {
      "name" "Crown of Black Nihility"
      "prefab" "wearable"
      "item_slot" "head"
      "model_player" "models/items/nightstalker/black_nihility/black_nihility_head.vmdl"
      "model_player1" "models/items/nightstalker/black_nihility/black_nihility_night_head.vmdl"
      "used_by_heroes" { "npc_dota_hero_night_stalker" "1" }
    }
    "493"
    {
      "name" "Tiny's Head"
      "prefab" "default_item"
      "item_slot" "head"
      "model_player" "models/heroes/tiny_01/tiny_01_head.vmdl"
      "model_player1" "models/heroes/tiny_02/tiny_02_head.vmdl"
      "model_player2" "models/heroes/tiny_03/tiny_03_head.vmdl"
      "model_player3" "models/heroes/tiny_04/tiny_04_head.vmdl"
      "used_by_heroes" { "npc_dota_hero_tiny" "1" }
    }
    "6866"
    {
      "name" "Elemental Ice Head"
      "prefab" "wearable"
      "item_slot" "head"
      "model_player" "models/items/tiny_01/glacial/glacial_tiny_01_head.vmdl"
      "model_player1" "models/items/tiny_02/glacial/glacial_tiny_02_head.vmdl"
      "model_player2" "models/items/tiny_03/glacial/glacial_tiny_03_head.vmdl"
      "model_player3" "models/items/tiny_04/glacial/glacial_tiny_04_head.vmdl"
      "used_by_heroes" { "npc_dota_hero_tiny" "1" }
    }
  }
}`

  const res = compileItemsGame(source, {
    night_stalker: { back: 'Span of Black Nihility', head: 'Crown of Black Nihility' },
    tiny: { head: 'Elemental Ice Head' }
  })

  assert.equal(res.report.validation.ok, true)
  assert.deepEqual(
    res.report.modelSwaps.map((s) => [s.destModel, s.sourceModel]),
    [
      ['models/heroes/nightstalker/nightstalker_wings.vmdl', 'models/items/nightstalker/black_nihility/black_nihility_back.vmdl'],
      [
        'models/heroes/nightstalker/nightstalker_wings_night.vmdl',
        'models/items/nightstalker/black_nihility/black_nihility_night_back.vmdl'
      ],
      ['models/heroes/tiny_01/tiny_01_head.vmdl', 'models/items/tiny_01/glacial/glacial_tiny_01_head.vmdl'],
      ['models/heroes/tiny_02/tiny_02_head.vmdl', 'models/items/tiny_02/glacial/glacial_tiny_02_head.vmdl'],
      ['models/heroes/tiny_03/tiny_03_head.vmdl', 'models/items/tiny_03/glacial/glacial_tiny_03_head.vmdl'],
      ['models/heroes/tiny_04/tiny_04_head.vmdl', 'models/items/tiny_04/glacial/glacial_tiny_04_head.vmdl']
    ]
  )

  const headBlock = readItemsSection(res.content).blocks.get('8661')!
  const headText = res.content.slice(headBlock.start, headBlock.end)
  assert.match(headText, /"model_player"\s+"models\/items\/nightstalker\/black_nihility\/black_nihility_head\.vmdl"/)
  assert.match(headText, /"model_player1"\s+"models\/items\/nightstalker\/black_nihility\/black_nihility_night_head\.vmdl"/)

  // Merging the empty-slot guest strips both `model_player` and `model_player1`.
  const guestNode = parseVdf(headText).root
  const backBlock = readItemsSection(res.content).blocks.get('337')!
  const hostNode = parseVdf(res.content.slice(backBlock.start, backBlock.end)).root
  const changes = applyMergedWearable({
    content: res.content,
    pick: { hero: 'night_stalker', slot: 'head', itemName: 'Crown of Black Nihility', targetId: '8661', reason: 'requested', style: 0 },
    host: hostNode,
    hostId: '337',
    guest: guestNode,
    guestModifiers: [],
    guestAdditions: [],
    stockModifiers: [],
    guestSkins: new Set(),
    hasNonZeroSkin: false,
    preserveVisuals: false,
    bodyMergedParticles: []
  })
  const mergedGuest = changes.get('8661')!
  assert.doesNotMatch(mergedGuest, /"model_player"/)
  assert.doesNotMatch(mergedGuest, /"model_player1"/)

  assert.equal(baseVariantModelForHero('night_stalker', 'model_player1'), 'models/heroes/nightstalker/nightstalker_night.vmdl')
  assert.equal(baseVariantModelForHero('tiny', 'model_player3'), 'models/heroes/tiny/tiny_04/tiny_04.vmdl')
})
