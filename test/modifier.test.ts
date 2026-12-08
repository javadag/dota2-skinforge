import test from 'node:test'
import assert from 'node:assert/strict'
import { HERO_BASE_MODELS, baseModelForHero } from '../src/main/services/modifier/heroBaseModels'
import { compileItemsGame } from '../src/main/services/modifier/compile'
import { readItemsSection } from '../src/main/services/modifier/itemBlocks'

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
