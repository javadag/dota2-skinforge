import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSchema, compileItemsGame } from '../src/main/services/modifier'
import { applyItemBlocks, readItemsSection } from '../src/main/services/modifier/itemBlocks'
import { isBaseHeroOverlay, resolveOverlayAbilityIcons } from '../src/main/services/pipeline/passes/resolveOverlayAbilityIcons'

test('a base Arcana/Persona overlay yields matching ability icons to equipped wearables while keeping the rest', () => {
  const icon = (asset: string, modifier: string) => `"asset_modifier" { "type" "ability_icon" "asset" "${asset}" "modifier" "${modifier}" }`
  const source = `"items_game" { "items" {
    "90" { "name" "Faceless Void's Head" "prefab" "default_item" "item_slot" "head"
      "used_by_heroes" { "npc_dota_hero_faceless_void" "1" } }
    "91" { "name" "Faceless Void's Shoulder" "prefab" "default_item" "item_slot" "shoulder"
      "used_by_heroes" { "npc_dota_hero_faceless_void" "1" } "model_player" "models/stock.vmdl" }
    "8268" { "name" "Jewel of Aeons" "prefab" "wearable" "item_slot" "shoulder" "item_rarity" "immortal"
      "used_by_heroes" { "npc_dota_hero_faceless_void" "1" } "model_player" "models/jewel.vmdl"
      "visuals" { ${icon('faceless_void_time_walk', 'faceless_void/jewelofaeons/faceless_void_time_walk_1')} } }
  } }`
  const schema = buildSchema(source)
  const { content, report } = compileItemsGame(source, { faceless_void: { shoulder: 'Jewel of Aeons' } })
  const arcanaOverlay = `{ "visuals" { ${icon('faceless_void_time_walk', 'faceless_void/arcana/faceless_void_time_walk_arcana')} ${icon('faceless_void_chronosphere', 'faceless_void/arcana/faceless_void_chronosphere_arcana')} } }`
  const { text } = applyItemBlocks(content, [['90', arcanaOverlay]])
  const yieldingTargets = new Set(['90'])
  const actual = resolveOverlayAbilityIcons(text, schema, report.applied, yieldingTargets)
  const span = readItemsSection(actual).blocks.get('90')!
  const visuals = actual.slice(span.start, span.end)

  assert.ok(visuals.includes(icon('faceless_void_time_walk', 'faceless_void/jewelofaeons/faceless_void_time_walk_1')))
  assert.ok(visuals.includes(icon('faceless_void_chronosphere', 'faceless_void/arcana/faceless_void_chronosphere_arcana')))
  assert.equal(resolveOverlayAbilityIcons(text, schema, [], yieldingTargets), text)
  assert.equal(resolveOverlayAbilityIcons(text, schema, report.applied, new Set()), text)
})

test('isBaseHeroOverlay identifies Arcanas and Personas but not regular Immortals', () => {
  assert.equal(isBaseHeroOverlay({ rarity: 'arcana', resolvedSlot: 'head' }), true)
  assert.equal(isBaseHeroOverlay({ rarity: 'mythical', resolvedSlot: 'persona_selector' }), true)
  assert.equal(isBaseHeroOverlay({ rarity: 'immortal', resolvedSlot: 'shoulder' }), false)
  assert.equal(isBaseHeroOverlay(undefined), false)
})
