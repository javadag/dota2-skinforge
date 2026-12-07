import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSchema, itemByName, resolveSlot, isPersonaSlot, personaVariantSlots, localize } from '../src/main/services/modifier/schema'
import { compileItemsGame } from '../src/main/services/modifier/compile'

test('item lookup accepts surrounding whitespace while preserving exact names and rejecting ambiguous aliases', () => {
  const source = `"items_game" { "items" {
    "1" { "name" "Default Head" "prefab" "default_item" "item_slot" "head"
      "used_by_heroes" { "axe" "1" } "model_player" "models/default.vmdl" }
    "2" { "name" "Padded Head " "prefab" "wearable" "item_slot" "head"
      "used_by_heroes" { "axe" "1" } "model_player" "models/padded.vmdl" }
    "3" { "name" "Exact" "prefab" "wearable" }
    "4" { "name" " Exact " "prefab" "wearable" }
    "5" { "name" " Ambiguous" "prefab" "wearable" }
    "6" { "name" "Ambiguous " "prefab" "wearable" }
  } }`
  const schema = buildSchema(source)
  assert.equal(itemByName(schema, 'Padded Head')?.id, '2')
  assert.equal(itemByName(schema, ' Padded Head ')?.id, '2')
  assert.equal(itemByName(schema, 'Exact')?.id, '3')
  assert.equal(itemByName(schema, ' Exact ')?.id, '4')
  assert.equal(itemByName(schema, 'Ambiguous'), undefined)
  for (const name of ['Padded Head', 'Padded Head ']) {
    const result = compileItemsGame(source, { axe: { head: name } })
    assert.deepEqual(result.report.skipped, [])
    assert.equal(result.report.modelSwaps[0]?.sourceModel, 'models/padded.vmdl')
  }
})

test('resolveSlot prioritizes explicit item_slot and infers from prefab', () => {
  const declared = resolveSlot({ slot: 'weapon', prefab: 'wearable' })
  assert.equal(declared.slot, 'weapon')
  assert.equal(declared.source, 'declared')

  // Taunt prefab infers taunt slot
  const taunt = resolveSlot({ slot: '', prefab: 'taunt' })
  assert.equal(taunt.slot, 'taunt')
  assert.equal(taunt.source, 'prefab')

  // Wearable without slot falls back to weapon convention
  const fallback = resolveSlot({ slot: '', prefab: 'wearable' })
  assert.equal(fallback.slot, 'weapon')
  assert.equal(fallback.source, 'fallback')
})

test('buildSchema lowercases item_slot so one hero never gets two slot groups', () => {
  // Valve writes "Legs" with a capital L for Drow's Death Shadow Boots — the only mixed-case
  // item_slot in items_game.txt.
  const schema = buildSchema(`"items_game"
{
  "items"
  {
    "5844"
    {
      "name" "Death Shadow Boots"
      "item_slot" "Legs"
      "prefab" "wearable"
      "used_by_heroes" { "drow_ranger" "1" }
    }
  }
}`)
  assert.equal(schema.items.get('5844')?.resolvedSlot, 'legs')
})

test('isPersonaSlot accurately identifies persona slots vs standard wearable slots', () => {
  assert.equal(isPersonaSlot('persona_selector'), true)
  assert.equal(isPersonaSlot('head_persona_1'), true)
  assert.equal(isPersonaSlot('weapon_persona_2'), true)

  assert.equal(isPersonaSlot('head'), false)
  assert.equal(isPersonaSlot('weapon'), false)
  assert.equal(isPersonaSlot('armor'), false)
})

test('schema indexing maps persona variants and filters stray persona items', () => {
  const mockItemsGame = `"items_game"
{
  "items"
  {
    "0"
    {
      "name" "default_cm_head"
      "item_slot" "head"
      "prefab" "default_item"
      "used_by_heroes" { "crystal_maiden" "1" }
    }
    "1"
    {
      "name" "default_cm_tail"
      "item_slot" "tail_persona_1"
      "prefab" "default_item"
      "used_by_heroes" { "crystal_maiden" "1" }
    }
    "2"
    {
      "name" "cm_persona_selector"
      "item_slot" "persona_selector"
      "prefab" "default_item"
      "used_by_heroes" { "crystal_maiden" "1" }
    }
    "3"
    {
      "name" "stray_clockwerk_item"
      "item_slot" "head_persona_1"
      "prefab" "default_item"
      "used_by_heroes" { "rattletrap" "1" }
    }
  }
}`
  const schema = buildSchema(mockItemsGame)
  assert.equal(schema.items.size, 4)

  // Crystal Maiden has persona_selector, so personaVariantSlots resolves
  const cmVariants = personaVariantSlots(schema, 'crystal_maiden')
  assert.equal(cmVariants.size > 0, true)
  // 'tail' bridges to 'back' via PERSONA_BASE_SLOT_BRIDGES
  assert.equal(cmVariants.has('back'), true)

  // Clockwerk has stray head_persona_1 but NO persona_selector, so personaVariantSlots is empty
  const clockVariants = personaVariantSlots(schema, 'rattletrap')
  assert.equal(clockVariants.size, 0)
})

test('localize matches mixed-case localization tokens case-insensitively', () => {
  const schema = buildSchema('"items_game" { "items" {} }', {
    localizationText: '"lang" { "Tokens" { "DOTA_Style_Arcana_Alt" "Second Style" } }'
  })
  assert.equal(localize(schema, '#dota_style_arcana_alt'), 'Second Style')
  assert.equal(localize(schema, '#DOTA_Style_Arcana_Alt'), 'Second Style')
})
