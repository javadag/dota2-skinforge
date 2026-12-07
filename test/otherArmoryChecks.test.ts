import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type OtherArmory, collectOtherArmoryFindings, syncOtherArmory } from '../scripts/armory/otherArmory'
import { makeSchema, makeItem } from './helpers/otherArmoryFixture'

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
