import assert from 'node:assert/strict'
import { test } from 'node:test'

import { collectOtherArmoryFindings, otherArmoryTargetFor, syncOtherArmory, type OtherArmory } from '../scripts/lib/otherArmory'
import { getStyleOptionsByName, inferStyleIndex, styleVariantBaseName } from '../src/shared/armory/itemStyles'
import type { SchemaIndex, SchemaItem } from '../src/main/services/modifier/schema'

function makeItem(overrides: Partial<SchemaItem> & { id: string; name: string; prefab: string }): SchemaItem {
  return {
    id: overrides.id,
    name: overrides.name,
    prefab: overrides.prefab,
    slot: overrides.slot ?? '',
    resolvedSlot: overrides.resolvedSlot ?? overrides.slot ?? '',
    slotSource: 'declared',
    rarity: overrides.rarity ?? 'mythical',
    heroes: overrides.heroes ?? [],
    model: '',
    particleFolder: '',
    image: overrides.image ?? `econ/items/test/${overrides.id}`,
    forcesDefaultSlots: [],
    forcesDefaultExceptions: [],
    entry: {} as SchemaItem['entry']
  }
}

function makeSchema(items: SchemaItem[]): SchemaIndex {
  return {
    items: new Map(items.map((item) => [item.id, item])),
    byName: new Map(items.map((item) => [item.name.toLowerCase(), item])),
    defaults: new Map(),
    localization: new Map(),
    personaSelectors: new Map(),
    assetModifierBundles: new Map()
  }
}

test('otherArmoryTargetFor maps supported non-hero prefabs and skips defaults/placeholders', () => {
  assert.deepEqual(otherArmoryTargetFor(makeItem({ id: '37187', name: 'Dark Carnival - Radiant Towers', prefab: 'radianttowers' })), {
    category: 'towers',
    slot: 'radiant'
  })
  assert.deepEqual(otherArmoryTargetFor(makeItem({ id: '37190', name: 'Dark Carnival - Dire Towers', prefab: 'diretowers' })), {
    category: 'towers',
    slot: 'dire'
  })
  assert.deepEqual(otherArmoryTargetFor(makeItem({ id: '34471', name: 'Ancient Mainspring Ticker', prefab: 'ancient' })), {
    category: 'ancient',
    slot: 'effect'
  })
  assert.deepEqual(otherArmoryTargetFor(makeItem({ id: '34538', name: 'Announcer: Ringmaster', prefab: 'announcer', slot: 'announcer' })), {
    category: 'announcers',
    slot: 'announcer'
  })
  assert.deepEqual(
    otherArmoryTargetFor(makeItem({ id: '34539', name: 'Mega-Kills: Ringmaster', prefab: 'announcer', slot: 'mega_kills' })),
    { category: 'announcers', slot: 'megakills' }
  )
  assert.deepEqual(otherArmoryTargetFor(makeItem({ id: '11551', name: 'Weather Ash', prefab: 'misc', slot: 'weather' })), {
    category: 'weather',
    slot: 'weather'
  })

  // Skips hero items, defaults, test placeholders, and unsupported prefabs
  assert.equal(otherArmoryTargetFor(makeItem({ id: '1', name: 'Hero Ward', prefab: 'ward', heroes: ['npc_dota_hero_lina'] })), undefined)
  assert.equal(otherArmoryTargetFor(makeItem({ id: '596', name: 'Default Ward', prefab: 'ward' })), undefined)
  assert.equal(otherArmoryTargetFor(makeItem({ id: '14912', name: 'No Kill Streak Effect', prefab: 'streak_effect' })), undefined)
  assert.equal(
    otherArmoryTargetFor(
      makeItem({ id: '13791', name: 'Battle Pass 2022 Versus Screen II', prefab: 'versus_screen', image: 'econ/testitem_slot_empty' })
    ),
    undefined
  )
  assert.equal(otherArmoryTargetFor(makeItem({ id: '801', name: 'Roshan Weapon', prefab: 'roshan', slot: 'weapon' })), undefined)
  assert.equal(otherArmoryTargetFor(makeItem({ id: '999', name: 'Some Loading Screen', prefab: 'loading_screen' })), undefined)
})

test('syncOtherArmory preserves legacy rows, avoids cross-category duplicates, and adds new items sorted', () => {
  const previous: OtherArmory = {
    courier: {
      name: 'Couriers',
      img: '../assets/categories/courier.svg',
      g: 'world',
      slots: [{ slot: 'courier', title: 'Courier', mods: [{ id: 10091, name: 'Baby Roshan', rarity: 'legendary', img: 'econ/courier/a' }] }]
    },
    roshan: {
      name: 'Roshan',
      img: '../assets/categories/roshan.svg',
      g: 'world',
      slots: [
        { slot: 'effect', title: 'Roshan', mods: [{ id: 10096, name: 'Legacy Golden Rosh', rarity: 'immortal', img: 'econ/rosh/a' }] }
      ]
    },
    towers: {
      name: 'Towers',
      img: '../assets/categories/towers.svg',
      g: 'world',
      slots: [
        {
          slot: 'radiant',
          title: 'Radiant Towers',
          mods: [{ id: 32619, name: 'Zebra Radiant Towers', rarity: 'mythical', img: 'econ/t/1' }]
        },
        { slot: 'dire', title: 'Dire Towers', mods: [] }
      ]
    }
  }

  const schema = makeSchema([
    makeItem({ id: '10091', name: 'Baby Roshan', prefab: 'courier', rarity: 'legendary', image: 'econ/courier/a' }),
    // Already lives in roshan/effect under a legacy name — must not be duplicated into courier/courier.
    makeItem({ id: '10096', name: 'Golden Baby Roshan', prefab: 'courier', rarity: 'immortal', image: 'econ/courier/gold' }),
    makeItem({ id: '37187', name: 'Dark Carnival - Radiant Towers', prefab: 'radianttowers', rarity: 'legendary', image: 'econ/t/dc_rad' }),
    makeItem({ id: '37190', name: 'Dark Carnival - Dire Towers', prefab: 'diretowers', rarity: 'legendary', image: 'econ/t/dc_dire' })
  ])

  const { next, added } = syncOtherArmory(previous, schema)
  assert.equal(added.length, 2)
  assert.equal(next.courier.slots[0].mods.length, 1)
  assert.equal(next.roshan.slots[0].mods[0].name, 'Legacy Golden Rosh')
  assert.deepEqual(
    next.towers.slots[0].mods.map((m) => m.name),
    ['Dark Carnival - Radiant Towers', 'Zebra Radiant Towers']
  )
  assert.deepEqual(
    next.towers.slots[1].mods.map((m) => m.id),
    [37190]
  )
})

test('collectOtherArmoryFindings flags missing and unknown items and repairs missing ones', () => {
  const other: OtherArmory = {
    wards: {
      name: 'Wards',
      img: '../assets/categories/wards.svg',
      g: 'world',
      slots: [{ slot: 'ward', title: 'Ward', mods: [{ id: 10010, name: 'Nightmare Beacon', rarity: 'common', img: 'econ/w/1' }] }]
    }
  }
  const schema = makeSchema([
    makeItem({ id: '10010', name: 'Nightmare Beacon', prefab: 'ward', rarity: 'common', image: 'econ/w/1' }),
    makeItem({ id: '31345', name: 'Dark Carnival Ward', prefab: 'ward', rarity: 'legendary', image: 'econ/w/dc' })
  ])

  const findings = collectOtherArmoryFindings(other, schema)
  assert.equal(findings.length, 1)
  assert.equal(findings[0].level, 'error')
  assert.match(findings[0].message, /31345/)
  assert.ok(findings[0].repair)

  findings[0].repair()
  assert.equal(collectOtherArmoryFindings(other, schema).length, 0)
  assert.deepEqual(
    other.wards.slots[0].mods.map((m) => m.id),
    [31345, 10010]
  )
})

test('syncOtherArmory and collectOtherArmoryFindings collapse duplicate-ID style rows to one canonical entry', () => {
  const other: OtherArmory = {
    courier: {
      name: 'Couriers',
      img: '../assets/categories/courier.svg',
      g: 'world',
      slots: [
        {
          slot: 'courier',
          title: 'Courier',
          mods: [
            { id: 11461, name: 'Onibi', rarity: 'immortal', img: 'econ/c/onibi' },
            { id: 11461, name: 'Onibi Style 1', rarity: 'rare', img: 'econ/c/onibi' },
            { id: 11461, name: 'Onibi Style 2', rarity: 'rare', img: 'econ/c/onibi' }
          ]
        }
      ]
    },
    huds: {
      name: 'HUD Skins',
      img: '../assets/categories/huds.svg',
      g: 'interface',
      slots: [
        {
          slot: 'hud',
          title: 'HUD Skin',
          mods: [
            { id: 10876, name: 'DotaCinema Bright HUD', rarity: 'rare', img: 'econ/h/dc' },
            { id: 10876, name: 'DotaCinema Dark HUD', rarity: 'rare', img: 'econ/h/dc' }
          ]
        }
      ]
    }
  }
  const schema = makeSchema([
    makeItem({ id: '11461', name: 'Onibi', prefab: 'courier', rarity: 'immortal', image: 'econ/c/onibi' }),
    makeItem({ id: '10876', name: 'DotaCinema HUD', prefab: 'hud_skin', rarity: 'rare', image: 'econ/h/dc' })
  ])

  const { next, deduped } = syncOtherArmory(other, schema)
  assert.equal(deduped, 3)
  assert.deepEqual(
    next.courier.slots[0].mods.map((m) => m.name),
    ['Onibi']
  )
  assert.deepEqual(
    next.huds.slots[0].mods.map((m) => m.name),
    ['DotaCinema HUD']
  )

  const findings = collectOtherArmoryFindings(other, schema)
  assert.equal(findings.length, 2)
  for (const finding of findings) finding.repair?.()
  assert.equal(collectOtherArmoryFindings(other, schema).length, 0)
})

test('legacy space-separated Style N names still resolve to their base item and style index', () => {
  assert.equal(styleVariantBaseName('Onibi Style 5'), 'Onibi')
  const options = getStyleOptionsByName('Onibi')
  assert.ok(options.length > 5)
  assert.equal(inferStyleIndex('Onibi Style 5', options), 4)
})
