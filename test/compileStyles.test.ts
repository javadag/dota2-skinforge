import test from 'node:test'
import assert from 'node:assert/strict'
import { isNode } from '../src/main/services/modifier/vdf'
import { buildSchema } from '../src/main/services/modifier/schema'
import { compileItemsGame } from '../src/main/services/modifier/compile'

test('a style with its own model uses that model at the stock wearable path', () => {
  const source = `"items_game" { "items" {
    "1" { "name" "Default Head" "prefab" "default_item" "item_slot" "head"
      "used_by_heroes" { "axe" "1" } "model_player" "models/stock.vmdl" }
    "2" { "name" "Styled Head" "prefab" "wearable" "item_slot" "head"
      "used_by_heroes" { "axe" "1" } "model_player" "models/regular.vmdl"
      "visuals" { "styles" {
        "0" { "skin" "0" }
        "1" { "model_player" "models/alternate.vmdl" "skin" "1" }
      } } }
  } }`

  const picks = { axe: { head: 'Styled Head' } }
  const regular = compileItemsGame(source, picks)
  const alternate = compileItemsGame(source, picks, { axe: { head: { style: 1 } } })
  assert.equal(regular.report.modelSwaps[0]?.sourceModel, 'models/regular.vmdl')
  assert.equal(alternate.report.modelSwaps[0]?.sourceModel, 'models/alternate.vmdl')
  assert.equal(alternate.report.modelSwaps[0]?.destModel, 'models/stock.vmdl')
  assert.equal(alternate.report.validation.ok, true)
})

test('styled wearable with skin writes visuals.skin and model_skin onto the default item', () => {
  const source = `"items_game"
{
  "items"
  {
    "1"
    {
      "name" "Default Armor"
      "prefab" "default_item"
      "item_slot" "armor"
      "model_player" "models/heroes/antimage/antimage_chest.vmdl"
      "used_by_heroes" { "npc_dota_hero_antimage" "1" }
    }
    "27560"
    {
      "name" "Pinions of Piety - Armor"
      "prefab" "wearable"
      "item_slot" "armor"
      "model_player" "models/items/antimage_female/am_screeauk/am_screeauk_armor.vmdl"
      "used_by_heroes" { "npc_dota_hero_antimage" "1" }
      "visuals"
      {
        "skip_model_combine" "1"
        "styles"
        {
          "0" { "name" "Style 0" "skin" "0" }
          "1" { "name" "Style 1" "skin" "1" }
        }
      }
    }
  }
}`
  const res = compileItemsGame(source, { antimage: { armor: 'Pinions of Piety - Armor' } }, { antimage: { armor: { style: 1 } } })
  assert.ok(res.report.validation.ok)
  assert.match(res.content, /"skin"\s+"1"/)
  assert.match(res.content, /"type"\s+"model_skin"/)
})

test('static_attributes socket asset_modifiers are folded into compiled default item visuals', () => {
  const source = `"items_game"
{
  "items"
  {
    "177"
    {
      "name" "Gyrocopter's Guns"
      "prefab" "default_item"
      "model_player" "models/heroes/gyro/gyro_guns.vmdl"
      "used_by_heroes" { "npc_dota_hero_gyrocopter" "1" }
    }
    "9261"
    {
      "name" "Atomic Ray Thrusters"
      "prefab" "wearable"
      "model_player" "models/items/gyrocopter/immortal_guns/immortal_guns.vmdl"
      "particle_folder" "particles/econ/items/gyrocopter/hero_gyrocopter_atomic"
      "used_by_heroes" { "npc_dota_hero_gyrocopter" "1" }
      "static_attributes"
      {
        "static socket 1"
        {
          "attribute_class" "socket"
          "value" "socket { required_hero: 'npc_dota_hero_gyrocopter' gem_def_index: 3005 } asset_modifier: 160"
        }
      }
      "visuals"
      {
        "skip_model_combine" "1"
        "asset_modifier0"
        {
          "type" "activity"
          "asset" "ALL"
          "modifier" "guns"
        }
      }
    }
    "100"
    {
      "name" "Necrophos's Head"
      "prefab" "default_item"
      "item_slot" "head"
      "model_player" "models/heroes/necrolyte/necrolyte_head.vmdl"
      "used_by_heroes" { "npc_dota_hero_necrolyte" "1" }
    }
    "6291"
    {
      "name" "Moldering Mask of Ka"
      "prefab" "wearable"
      "item_slot" "head"
      "model_player" "models/items/necrolyte/necronub_head/necronub_head.vmdl"
      "used_by_heroes" { "npc_dota_hero_necrolyte" "1" }
      "static_attributes"
      {
        "static socket 1"
        {
          "attribute_class" "socket"
          "value" "socket { required_hero: 'npc_dota_hero_necrolyte' gem_def_index: 3005 } asset_modifier: 91"
        }
      }
    }
  }
  "asset_modifiers"
  {
    "160"
    {
      "name" "atomic_ray_thrusters"
      "asset_modifier0"
      {
        "type" "ability_icon"
        "asset" "gyrocopter_rocket_barrage"
        "modifier" "gyrocopter/atomic_ray_thrusters/atomicraythrusters_rocket_barrage"
        "apply_when_equipped_in_ability_effects_slot" "1"
      }
    }
    "91"
    {
      "name" "necronub_head"
      "file" "particles/econ/items/necrolyte/necronub_base_attack"
      "0"
      {
        "type" "ability_icon"
        "asset" "necrolyte_ghost_shroud"
        "modifier" "necrolyte/necronub/necrolyte_sadist"
      }
      "1"
      {
        "type" "particle"
        "asset" "particles/units/heroes/hero_necrolyte/necrolyte_base_attack.vpcf"
        "modifier" "particles/econ/items/necrolyte/necronub_base_attack/necrolyte_base_attack_ka.vpcf"
      }
    }
  }
}`
  const res = compileItemsGame(source, {
    gyrocopter: { weapon: 'Atomic Ray Thrusters' },
    necrolyte: { head: 'Moldering Mask of Ka' }
  })

  assert.equal(res.report.validation.ok, true)
  const rebuilt = buildSchema(res.content)

  const gyroDefault = rebuilt.items.get('177')!.entry.value
  assert.ok(isNode(gyroDefault))
  const gyroText = res.content.slice(gyroDefault.start, gyroDefault.end)
  assert.match(gyroText, /"type"\s+"ability_icon"/)
  assert.match(gyroText, /"asset"\s+"gyrocopter_rocket_barrage"/)
  assert.match(gyroText, /"modifier"\s+"gyrocopter\/atomic_ray_thrusters\/atomicraythrusters_rocket_barrage"/)
  assert.doesNotMatch(gyroText, /apply_when_equipped/)

  const necroDefault = rebuilt.items.get('100')!.entry.value
  assert.ok(isNode(necroDefault))
  const necroText = res.content.slice(necroDefault.start, necroDefault.end)
  assert.match(necroText, /"particle_folder"\s+"particles\/econ\/items\/necrolyte\/necronub_base_attack"/)
  assert.match(necroText, /"modifier"\s+"necrolyte\/necronub\/necrolyte_sadist"/)
  assert.match(necroText, /necrolyte_base_attack_ka\.vpcf/)
})

test('flat string-valued static_attributes socket asset_modifiers are folded into compiled default item visuals', () => {
  const source = `"items_game"
{
  "items"
  {
    "180"
    {
      "name" "Nature's Prophet's Staff"
      "prefab" "default_item"
      "model_player" "models/heroes/furion/furion_staff.vmdl"
      "used_by_heroes" { "npc_dota_hero_furion" "1" }
    }
    "7278"
    {
      "name" "Sufferwood Sapling"
      "prefab" "wearable"
      "model_player" "models/items/furion/dark_staff/dark_staff.vmdl"
      "used_by_heroes" { "npc_dota_hero_furion" "1" }
      "static_attributes"
      {
        "international tag" "2015"
        "static socket 1" "socket { required_hero: 'npc_dota_hero_furion' gem_def_index: 3005 } asset_modifier: 159"
      }
      "visuals"
      {
        "skip_model_combine" "1"
      }
    }
  }
  "asset_modifiers"
  {
    "159"
    {
      "name" "sufferwood_sapling"
      "asset_modifier0"
      {
        "type" "ability_icon"
        "asset" "furion_teleportation"
        "modifier" "furion/sufferwood_sapling/furion_sufferwood_sapling_tp"
        "apply_when_equipped_in_ability_effects_slot" "2"
      }
    }
  }
}`
  const res = compileItemsGame(source, { furion: { weapon: 'Sufferwood Sapling' } })
  assert.equal(res.report.validation.ok, true)

  const rebuilt = buildSchema(res.content)
  const furionDefault = rebuilt.items.get('180')!.entry.value
  assert.ok(isNode(furionDefault))
  const furionText = res.content.slice(furionDefault.start, furionDefault.end)
  assert.match(furionText, /"type"\s+"ability_icon"/)
  assert.match(furionText, /"asset"\s+"furion_teleportation"/)
  assert.match(furionText, /"modifier"\s+"furion\/sufferwood_sapling\/furion_sufferwood_sapling_tp"/)
  assert.doesNotMatch(furionText, /apply_when_equipped/)
})
