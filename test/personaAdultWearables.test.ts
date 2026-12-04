import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSchema } from '../src/main/services/modifier'
import { getNode, getString, parseVdf } from '../src/main/services/modifier/vdf'
import { readItemsSection } from '../src/main/services/pipeline/itemsGamePatcher'
import { neutralizePersonaAdultWearables } from '../src/main/services/pipeline/passes/neutralizePersonaAdultWearables'

function readItemBlock(content: string, id: string) {
  const span = readItemsSection(content).blocks.get(id)
  assert.ok(span, `expected item ${id} to exist`)
  return parseVdf(content.slice(span.start, span.end)).root
}

test('neutralizes adult wearables for active persona heroes while preserving persona, non-body, and other-hero items', () => {
  const source = `"items_game"
{
\t"items"
\t{
\t\t"98"
\t\t{
\t\t\t"name"\t\t"Default Invoker Cape"
\t\t\t"prefab"\t\t"default_item"
\t\t\t"item_slot"\t\t"back"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" }
\t\t\t"model_player"\t\t"models/heroes/invoker/invoker_cape.vmdl"
\t\t\t"particle_folder"\t\t"particles/units/heroes/hero_invoker_kid"
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"skip_model_combine"\t\t"1"
\t\t\t}
\t\t}
\t\t"99"
\t\t{
\t\t\t"name"\t\t"Default Invoker Hero Base"
\t\t\t"prefab"\t\t"default_item"
\t\t\t"item_slot"\t\t"hero_base"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" }
\t\t}
\t\t"8627"
\t\t{
\t\t\t"name"\t\t"Dark Artistry Cape"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"back"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" }
\t\t\t"model_player"\t\t"models/items/invoker/dark_artistry/dark_artistry_cape.vmdl"
\t\t\t"model_player1"\t\t"models/items/invoker/dark_artistry/dark_artistry_cape_alt.vmdl"
\t\t\t"additional_wearable"\t\t"models/items/invoker/dark_artistry/extra.vmdl"
\t\t\t"particle_folder"\t\t"particles/econ/items/invoker/dark_artistry"
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier0"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"entity_model"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_invoker"
\t\t\t\t\t"modifier"\t\t"models/items/invoker/adult_arcana.vmdl"
\t\t\t\t}
\t\t\t}
\t\t}
\t\t"8628"
\t\t{
\t\t\t"name"\t\t"Adult Hero Base Arcana"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"hero_base"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" }
\t\t\t"model_player"\t\t"models/items/invoker/adult_base.vmdl"
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier0"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"entity_model"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_invoker"
\t\t\t\t\t"modifier"\t\t"models/items/invoker/adult_body.vmdl"
\t\t\t\t}
\t\t\t}
\t\t}
\t\t"13042"
\t\t{
\t\t\t"name"\t\t"Acolyte of the Lost Arts"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"persona_selector"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" }
\t\t\t"model_player"\t\t"models/heroes/invoker_kid/invoker_kid.vmdl"
\t\t}
\t\t"13043"
\t\t{
\t\t\t"name"\t\t"Kid Invoker Custom Cape"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"back_persona_1"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" }
\t\t\t"model_player"\t\t"models/items/invoker_kid/custom_cape.vmdl"
\t\t}
\t\t"13044"
\t\t{
\t\t\t"name"\t\t"Dark Artistry Forge Spirit"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"summon"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" }
\t\t\t"model_player"\t\t"models/items/invoker/forge_spirit.vmdl"
\t\t}
\t\t"13045"
\t\t{
\t\t\t"name"\t\t"Shared Pet"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"misc"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_invoker"\t\t"1" "npc_dota_hero_axe"\t\t"1" }
\t\t\t"model_player"\t\t"models/items/pet/almond.vmdl"
\t\t}
\t\t"13046"
\t\t{
\t\t\t"name"\t\t"Axe Adult Helmet"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"head"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_axe"\t\t"1" }
\t\t\t"model_player"\t\t"models/items/axe/helmet.vmdl"
\t\t}
\t}
}`

  const schema = buildSchema(source)

  // No-op when no persona heroes are active.
  const noop = neutralizePersonaAdultWearables(source, schema, new Set())
  assert.equal(noop.content, source)
  assert.deepEqual(noop.targets, [])

  const result = neutralizePersonaAdultWearables(source, schema, new Set(['invoker']))
  assert.deepEqual(result.targets.sort(), ['8627', '8628'])

  // Adult back wearable keeps its own precached model_player paths in items_game.txt,
  // strips adult visuals/additional_wearable, and emits VPK modelOverrides onto default Invoker cape.
  const adultCape = readItemBlock(result.content, '8627')
  assert.equal(getString(adultCape, 'model_player'), 'models/items/invoker/dark_artistry/dark_artistry_cape.vmdl')
  assert.equal(getString(adultCape, 'model_player1'), 'models/items/invoker/dark_artistry/dark_artistry_cape_alt.vmdl')
  assert.equal(getString(adultCape, 'additional_wearable'), undefined)
  assert.equal(getString(adultCape, 'particle_folder'), 'particles/units/heroes/hero_invoker_kid')
  assert.equal(getString(getNode(adultCape, 'visuals'), 'skip_model_combine'), '1')
  assert.equal(getNode(getNode(adultCape, 'visuals'), 'asset_modifier0'), undefined)

  // Adult hero_base wearable keeps its own model_player (overridden to invisiblebox in VPK)
  // and strips adult visuals while setting skip_model_combine=1.
  const adultBase = readItemBlock(result.content, '8628')
  assert.equal(getString(adultBase, 'model_player'), 'models/items/invoker/adult_base.vmdl')
  assert.equal(getString(getNode(adultBase, 'visuals'), 'skip_model_combine'), '1')
  assert.equal(getNode(getNode(adultBase, 'visuals'), 'asset_modifier0'), undefined)

  assert.deepEqual(result.modelOverrides, [
    {
      destPath: 'models/items/invoker/dark_artistry/dark_artistry_cape.vmdl_c',
      sourcePath: 'models/heroes/invoker/invoker_cape.vmdl_c'
    },
    {
      destPath: 'models/items/invoker/dark_artistry/dark_artistry_cape_alt.vmdl_c',
      sourcePath: 'models/heroes/invoker/invoker_cape.vmdl_c'
    },
    {
      destPath: 'models/items/invoker/adult_base.vmdl_c',
      sourcePath: 'models/development/invisiblebox.vmdl_c'
    }
  ])

  // Persona selector, persona piece, summon, shared multi-hero pet, and other heroes stay untouched.
  assert.equal(getString(readItemBlock(result.content, '13042'), 'model_player'), 'models/heroes/invoker_kid/invoker_kid.vmdl')
  assert.equal(getString(readItemBlock(result.content, '13043'), 'model_player'), 'models/items/invoker_kid/custom_cape.vmdl')
  assert.equal(getString(readItemBlock(result.content, '13044'), 'model_player'), 'models/items/invoker/forge_spirit.vmdl')
  assert.equal(getString(readItemBlock(result.content, '13045'), 'model_player'), 'models/items/pet/almond.vmdl')
  assert.equal(getString(readItemBlock(result.content, '13046'), 'model_player'), 'models/items/axe/helmet.vmdl')
})

test('never overwrites shared placeholder models like invisiblebox.vmdl', () => {
  const source = `"items_game"
{
\t"items"
\t{
\t\t"1"
\t\t{
\t\t\t"name"\t\t"Default Axe Weapon"
\t\t\t"prefab"\t\t"default_item"
\t\t\t"item_slot"\t\t"weapon"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_axe"\t\t"1" }
\t\t\t"model_player"\t\t"models/heroes/axe/axe_weapon.vmdl"
\t\t}
\t\t"12964"
\t\t{
\t\t\t"name"\t\t"Fists of Axe Unleashed"
\t\t\t"prefab"\t\t"wearable"
\t\t\t"item_slot"\t\t"weapon"
\t\t\t"used_by_heroes"\t\t{ "npc_dota_hero_axe"\t\t"1" }
\t\t\t"model_player"\t\t"models/development/invisiblebox.vmdl"
\t\t}
\t}
}`
  const schema = buildSchema(source)
  const result = neutralizePersonaAdultWearables(source, schema, new Set(['axe']))
  assert.deepEqual(result.modelOverrides, [])
})
