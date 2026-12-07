import test from 'node:test'
import assert from 'node:assert/strict'
import { compileItemsGame } from '../src/main/services/modifier/compile'

test('a replacement Persona mirrors official gear and rejects regular gear in the same build', () => {
  const personaModel = 'models/heroes/antimage_female/antimage_female.vmdl'
  const item = (id: number, name: string, slot: string, prefab: string, model?: string) => `
    "${id}" {
      "name" "${name}"
      "item_slot" "${slot}"
      "prefab" "${prefab}"
      "used_by_heroes" { "antimage" "1" }
      ${model ? `"model_player" "${model}"` : ''}
    }`
  const source = `"items_game" {
    "items" {
      ${item(1, 'Default Weapon', 'weapon', 'default_item', 'models/male_weapon.vmdl')}
      ${item(2, 'Default Persona Weapon', 'weapon_persona_1', 'default_item', 'models/persona_weapon.vmdl')}
      ${item(3, 'Default Persona Selector', 'persona_selector', 'default_item')}
      ${item(4, 'Regular Weapon', 'weapon', 'wearable', 'models/regular_weapon.vmdl')}
      ${item(5, 'Official Persona Weapon', 'weapon_persona_1', 'wearable', 'models/official_weapon.vmdl')}
      "13783" {
        "name" "The Disciple's Path"
        "item_slot" "persona_selector"
        "prefab" "wearable"
        "used_by_heroes" { "antimage" "1" }
        "visuals" {
          "asset_modifier" { "type" "persona" "persona" "1" }
          "asset_modifier" { "type" "entity_model" "asset" "npc_dota_hero_antimage" "modifier" "${personaModel}" }
        }
      }
    }
  }`
  const options = { overlayIds: [13783], personaSlotsOnlyIds: [13783] }
  const { report } = compileItemsGame(
    source,
    { antimage: { weapon: 'Regular Weapon', persona_weapon: 'Official Persona Weapon' } },
    {},
    options
  )

  assert.ok(report.validation.ok)
  assert.equal(report.skipped[0]?.itemName, 'Regular Weapon')
  assert.deepEqual(report.entityModelOverrides, [])
  assert.deepEqual(
    report.modelSwaps.map((swap) => [swap.destModel, swap.sourceModel]),
    [
      ['models/persona_weapon.vmdl', 'models/official_weapon.vmdl'],
      ['models/male_weapon.vmdl', 'models/official_weapon.vmdl']
    ]
  )
  assert.equal(report.applied.find((patch) => patch.slot === 'persona_selector')?.reason, 'persona-activation')

  const regular = compileItemsGame(source, { antimage: { weapon: 'Regular Weapon' } }, {}, options).report
  assert.deepEqual(
    regular.modelSwaps.map((swap) => swap.destModel),
    ['models/male_weapon.vmdl']
  )
})

test('overlay personas keep uncovered base slots untouched instead of pointing them at prop_null', () => {
  const source = `"items_game" {
    "items" {
      "1" { "name" "Default Weapon" "item_slot" "weapon" "prefab" "default_item" "used_by_heroes" { "phantom_assassin" "1" } "model_player" "models/pa_weapon.vmdl" }
      "2" { "name" "Default Back" "item_slot" "back" "prefab" "default_item" "used_by_heroes" { "phantom_assassin" "1" } "model_player" "models/pa_cape.vmdl" }
      "3" { "name" "Default Persona Selector" "item_slot" "persona_selector" "prefab" "default_item" "used_by_heroes" { "phantom_assassin" "1" } }
      "22723" {
        "name" "Exile Unveiled"
        "item_slot" "persona_selector"
        "prefab" "wearable"
        "used_by_heroes" { "phantom_assassin" "1" }
        "visuals" {
          "asset_modifier" { "type" "persona" "persona" "1" }
          "asset_modifier" { "type" "entity_model" "asset" "npc_dota_hero_phantom_assassin" "modifier" "models/heroes/phantom_assassin_persona/phantom_assassin_persona.vmdl" }
        }
      }
    }
  }`

  const overlay = compileItemsGame(source, { phantom_assassin: { persona: 'Exile Unveiled' } }, {}, { overlayIds: [22723] })
  assert.ok(overlay.report.validation.ok)
  assert.equal(
    overlay.report.applied.some((a) => a.reason === 'persona-hide'),
    false
  )
  assert.equal(overlay.content.includes('prop_null'), false)

  const nonOverlay = compileItemsGame(source, { phantom_assassin: { persona: 'Exile Unveiled' } }, {})
  assert.ok(nonOverlay.report.validation.ok)
  assert.equal(
    nonOverlay.report.applied.some((a) => a.reason === 'persona-hide' && a.targetId === '2'),
    true
  )
  assert.equal(nonOverlay.content.includes('prop_null'), true)
})
