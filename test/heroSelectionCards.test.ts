import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectHeroSelectionCardCopies } from '../src/main/services/assets/heroSelectionCards'

test('collectHeroSelectionCardCopies maps active icon_replacement_hero modifiers and skips inactive styles', () => {
  const itemsGame = `"items_game"
{
\t"items"
\t{
\t\t"732"
\t\t{
\t\t\t"name"\t\t"Dragon Knight's Persona"
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"icon_replacement_hero"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_dragon_knight"
\t\t\t\t\t"modifier"\t\t"npc_dota_hero_dragon_knight_persona1"
\t\t\t\t\t"force_display"\t\t"1"
\t\t\t\t}
\t\t\t}
\t\t}
\t\t"90"
\t\t{
\t\t\t"name"\t\t"Faceless Void's Head"
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier0"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"icon_replacement_hero"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_faceless_void"
\t\t\t\t\t"modifier"\t\t"npc_dota_hero_faceless_void_alt1"
\t\t\t\t\t"style"\t\t"0"
\t\t\t\t}
\t\t\t\t"asset_modifier1"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"icon_replacement_hero"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_faceless_void"
\t\t\t\t\t"modifier"\t\t"npc_dota_hero_faceless_void_alt2"
\t\t\t\t\t"style"\t\t"1"
\t\t\t\t}
\t\t\t}
\t\t}
\t\t"319"
\t\t{
\t\t\t"name"\t\t"Unpatched Lina"
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"icon_replacement_hero"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_lina"
\t\t\t\t\t"modifier"\t\t"npc_dota_hero_lina_alt1"
\t\t\t\t}
\t\t\t}
\t\t}
\t}
}
`

  const copies = collectHeroSelectionCardCopies(itemsGame, new Set(['732', '90']))
  assert.deepEqual(copies, [
    {
      src: 'panorama/images/heroes/selection/npc_dota_hero_dragon_knight_persona1_png.vtex_c',
      dst: 'panorama/images/heroes/selection/npc_dota_hero_dragon_knight_png.vtex_c'
    },
    {
      src: 'panorama/images/heroes/selection/npc_dota_hero_faceless_void_alt1_png.vtex_c',
      dst: 'panorama/images/heroes/selection/npc_dota_hero_faceless_void_png.vtex_c'
    }
  ])
})

test('collectHeroSelectionCardCopies prefers force_display persona icons over non-forced overrides', () => {
  const itemsGame = `"items_game"
{
\t"items"
\t{
\t\t"38"
\t\t{
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"icon_replacement_hero"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_crystal_maiden"
\t\t\t\t\t"modifier"\t\t"npc_dota_hero_crystal_maiden_alt1"
\t\t\t\t}
\t\t\t}
\t\t}
\t\t"707"
\t\t{
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"icon_replacement_hero"
\t\t\t\t\t"asset"\t\t"npc_dota_hero_crystal_maiden"
\t\t\t\t\t"modifier"\t\t"npc_dota_hero_crystal_maiden_persona1"
\t\t\t\t\t"force_display"\t\t"1"
\t\t\t\t}
\t\t\t}
\t\t}
\t}
}
`

  const copies = collectHeroSelectionCardCopies(itemsGame, new Set(['38', '707']))
  assert.deepEqual(copies, [
    {
      src: 'panorama/images/heroes/selection/npc_dota_hero_crystal_maiden_persona1_png.vtex_c',
      dst: 'panorama/images/heroes/selection/npc_dota_hero_crystal_maiden_png.vtex_c'
    }
  ])
})
