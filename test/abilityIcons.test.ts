import assert from 'node:assert/strict'
import test from 'node:test'
import { getHeroAbilitySlots, readAbilityIconModifiers, resolveSchemaStyle } from '../src/main/services/assets/abilityIconResolver'
import { buildSchema, staticSocketModifiers } from '../src/main/services/modifier'
import { getNode, isNode, materializeDeep, parseVdf } from '../src/main/services/modifier/vdf'
import { applyAbilityIconOverrides } from '../src/main/services/pipeline/passes/applyUserAbilityIcons'
import { mirrorEventAbilityIcons } from '../src/main/services/pipeline/passes/mirrorEventAbilityIcons'
import type { VpkEntry, VpkIndex } from '../src/main/services/dota/vpkService'

const ability = 'drow_ranger_wave_of_silence'
const icon = 'axe_berserkers_call'
const resource = (text: string): VpkEntry => ({ archive: 0x7fff, offset: 0, length: 0, preload: Buffer.from(text) })
const stock: VpkIndex = {
  dir: '',
  entries: new Map([
    [
      'scripts/npc/heroes/npc_dota_hero_drow_ranger.txt',
      resource(`"DOTAHeroes" {
      "npc_dota_hero_drow_ranger" {
        "Ability6" "drow_ranger_marksmanship"
        "Ability2" "${ability}"
        "Ability3" "generic_hidden"
        "Ability4" "${ability}"
        "Ability10" "special_bonus_unique_drow_ranger"
      }
    }`)
    ],
    [`panorama/images/spellicons/${icon}_png.vtex_c`, resource('')]
  ])
}

test('ability slots preserve their game order and omit duplicate, hidden and talent slots', () => {
  assert.deepEqual(getHeroAbilitySlots(stock, 'drow_ranger'), [
    { id: ability, slot: 2 },
    { id: 'drow_ranger_marksmanship', slot: 6 }
  ])
})

test('a standalone override adds a wearable redirect and replaces the loadout redirect without touching other heroes', () => {
  const content = `"items_game" { "items" {
    "1" { "name" "Default Drow Head" "prefab" "default_item" "item_slot" "head"
      "model_player" "models/drow_head.vmdl" "used_by_heroes" { "npc_dota_hero_drow_ranger" "1" } }
    "2" { "name" "Default Drow Base" "prefab" "default_item" "item_slot" "hero_base"
      "used_by_heroes" { "npc_dota_hero_drow_ranger" "1" }
      "visuals" {
        "asset_modifier" { "type" "ability_icon" "asset" "${ability}" "modifier" "drow_arcana" "style" "1" }
        "asset_modifier" { "type" "particle" "asset" "existing" "modifier" "replacement" }
      }
    }
    "3" { "name" "Default Axe Head" "prefab" "default_item" "item_slot" "head"
      "model_player" "models/axe_head.vmdl" "used_by_heroes" { "npc_dota_hero_axe" "1" } }
  } }`
  const schema = buildSchema(content)
  const warnings: string[] = []
  const result = applyAbilityIconOverrides(
    content,
    schema,
    stock,
    {
      'drow ranger': { [ability]: icon, unrelated_ability: icon }
    },
    warnings
  )
  assert.deepEqual(result.targets, ['1', '2'])
  assert.equal(warnings.length, 1)
  const rebuilt = buildSchema(result.content)
  for (const id of ['1', '2']) {
    const node = rebuilt.items.get(id)!.entry.value
    assert(isNode(node))
    materializeDeep(result.content, node)
    const modifiers = readAbilityIconModifiers(getNode(node, 'visuals'))
    assert.deepEqual(
      modifiers.map(({ ability, icon }) => ({ ability, icon })),
      [{ ability, icon }]
    )
  }
  assert.match(result.content, /"type"\s+"particle"\s+"asset"\s+"existing"/)
  const untouched = rebuilt.items.get('3')!.entry
  const original = schema.items.get('3')!.entry
  assert.equal(result.content.slice(untouched.valueStart, untouched.valueEnd), content.slice(original.valueStart, original.valueEnd))
  assert.equal(applyAbilityIconOverrides(content, schema, stock, {}, []).content, content)
})

test('minimum_priority ability_icon modifiers have lower priority than normal wearable icons', () => {
  const arcanaVisuals = parseVdf(`"visuals" {
    "asset_modifier" { "type" "ability_icon" "asset" "phantom_assassin_stifling_dagger" "modifier" "phantom_assassin_arcana_stifling_dagger" "minimum_priority" "1" }
  }`).root
  const immortalVisuals = parseVdf(`"visuals" {
    "asset_modifier" { "type" "ability_icon" "asset" "phantom_assassin_stifling_dagger" "modifier" "phantom_assassin/ti8_immortal_helmet/phantom_assassin_stifling_dagger_immortal" }
  }`).root
  const [arcanaMod] = readAbilityIconModifiers(arcanaVisuals)
  const [immortalMod] = readAbilityIconModifiers(immortalVisuals)
  assert.ok(immortalMod.priority > arcanaMod.priority)
})

test('synthetic UI styles map back to their underlying Valve schema style for ability icons', () => {
  const schema = buildSchema(`"items_game" { "items" {} }`)
  const qopArcanaVisuals = parseVdf(`"visuals" {
    "styles" {
      "0" { "name" "#DOTA_Style_Queen_of_Pain_Arcana_Style0" "skin" "0" }
      "1" { "name" "#DOTA_Style_Queen_of_Pain_Arcana_Style1" "skin" "1" }
    }
  }`).root
  assert.equal(resolveSchemaStyle(schema, qopArcanaVisuals, 'Eminence of Ristul', 0), 0)
  assert.equal(resolveSchemaStyle(schema, qopArcanaVisuals, 'Eminence of Ristul', 1), 1)
  assert.equal(resolveSchemaStyle(schema, qopArcanaVisuals, 'Eminence of Ristul', 2), 0)
  assert.equal(resolveSchemaStyle(schema, qopArcanaVisuals, 'Eminence of Ristul', 3), 1)
})

test('readAbilityIconModifiers includes ability_icon entries from static_attributes sockets', () => {
  const source = `"items_game" {
    "items" {
      "9261" {
        "name" "Atomic Ray Thrusters"
        "prefab" "wearable"
        "static_attributes" {
          "static socket 1" {
            "attribute_class" "socket"
            "value" "socket { required_hero: 'npc_dota_hero_gyrocopter' gem_def_index: 3005 } asset_modifier: 160"
          }
        }
        "visuals" { "skip_model_combine" "1" }
      }
      "7278" {
        "name" "Sufferwood Sapling"
        "prefab" "wearable"
        "static_attributes" {
          "static socket 1" "socket { required_hero: 'npc_dota_hero_furion' gem_def_index: 3005 } asset_modifier: 159"
        }
        "visuals" { "skip_model_combine" "1" }
      }
    }
    "asset_modifiers" {
      "159" {
        "name" "sufferwood_sapling"
        "asset_modifier0" {
          "type" "ability_icon"
          "asset" "furion_teleportation"
          "modifier" "furion/sufferwood_sapling/furion_sufferwood_sapling_tp"
          "apply_when_equipped_in_ability_effects_slot" "2"
        }
      }
      "160" {
        "name" "atomic_ray_thrusters"
        "asset_modifier0" {
          "type" "ability_icon"
          "asset" "gyrocopter_rocket_barrage"
          "modifier" "gyrocopter/atomic_ray_thrusters/atomicraythrusters_rocket_barrage"
          "apply_when_equipped_in_ability_effects_slot" "1"
        }
      }
    }
  }`
  const schema = buildSchema(source)
  const node = schema.items.get('9261')!.entry.value
  assert(isNode(node))
  materializeDeep(source, node)
  const mods = readAbilityIconModifiers(getNode(node, 'visuals'), staticSocketModifiers(schema, node).modifiers)
  assert.deepEqual(
    mods.map(({ ability: a, icon: i }) => ({ ability: a, icon: i })),
    [{ ability: 'gyrocopter_rocket_barrage', icon: 'gyrocopter/atomic_ray_thrusters/atomicraythrusters_rocket_barrage' }]
  )

  const saplingNode = schema.items.get('7278')!.entry.value
  assert(isNode(saplingNode))
  materializeDeep(source, saplingNode)
  const saplingMods = readAbilityIconModifiers(getNode(saplingNode, 'visuals'), staticSocketModifiers(schema, saplingNode).modifiers)
  assert.deepEqual(
    saplingMods.map(({ ability: a, icon: i }) => ({ ability: a, icon: i })),
    [{ ability: 'furion_teleportation', icon: 'furion/sufferwood_sapling/furion_sufferwood_sapling_tp' }]
  )
})

test('mirrorEventAbilityIcons duplicates ability_icon modifiers onto renamed event abilities without touching other items', () => {
  const customHeroes = `"DOTAHeroes" {
    "npc_dota_hero_drow_ranger_dc" {
      "override_hero" "npc_dota_hero_drow_ranger"
      "Ability2" "${ability}_dc"
      "Ability6" "drow_ranger_marksmanship"
    }
  }`
  const content = `"items_game" { "items" {
    "1" { "name" "Default Drow Head" "prefab" "default_item" "item_slot" "head"
      "visuals" {
        "asset_modifier" { "type" "ability_icon" "asset" "${ability}" "modifier" "custom_silence_icon" }
        "asset_modifier" { "type" "ability_icon" "asset" "drow_ranger_marksmanship" "modifier" "custom_ult_icon" }
      }
    }
    "2" { "name" "Unpatched Item" "prefab" "default_item" "item_slot" "weapon"
      "visuals" {
        "asset_modifier" { "type" "ability_icon" "asset" "${ability}" "modifier" "untouched_icon" }
      }
    }
  } }`

  const result = mirrorEventAbilityIcons(content, stock, new Set(['1']), [customHeroes])
  assert.deepEqual(result.targets, ['1'])

  const rebuilt = buildSchema(result.content)
  const node1 = rebuilt.items.get('1')!.entry.value
  assert(isNode(node1))
  materializeDeep(result.content, node1)
  const mods1 = readAbilityIconModifiers(getNode(node1, 'visuals')).map(({ ability: a, icon: i }) => ({ ability: a, icon: i }))
  assert.deepEqual(mods1, [
    { ability, icon: 'custom_silence_icon' },
    { ability: 'drow_ranger_marksmanship', icon: 'custom_ult_icon' },
    { ability: `${ability}_dc`, icon: 'custom_silence_icon' }
  ])

  const node2 = rebuilt.items.get('2')!.entry.value
  assert(isNode(node2))
  materializeDeep(result.content, node2)
  assert.equal(readAbilityIconModifiers(getNode(node2, 'visuals')).length, 1)
})
