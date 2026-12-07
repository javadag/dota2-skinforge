import test from 'node:test'
import assert from 'node:assert/strict'
import { HERO_BASE_MODELS, baseModelForHero } from '../src/main/services/modifier/heroBaseModels'
import { compileItemsGame } from '../src/main/services/modifier/compile'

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
