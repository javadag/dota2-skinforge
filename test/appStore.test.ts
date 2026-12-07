import './helpers/loadCatalog'
import test from 'node:test'
import assert from 'node:assert/strict'
import { dropStaleStyles } from '../src/shared/armory/customization'
import { createTestStore } from './helpers/loadoutStoreFixture'
export { createTestStore } from './helpers/loadoutStoreFixture'

test('dropStaleStyles clears a slot style only when its item changes', () => {
  const cust = { earthshaker: { arms: { style: 2 }, belt: { style: 1 } } }
  const armsAndBelt = { arms: 'Arms A', belt: 'Belt B' }

  // Re-equipping the same item keeps the saved style, by identity: no write, no re-render.
  assert.equal(dropStaleStyles(cust, 'earthshaker', armsAndBelt, { ...armsAndBelt }), cust)

  // A different item in the slot takes its style choice with it; untouched slots stay.
  const changed = dropStaleStyles(cust, 'earthshaker', armsAndBelt, { arms: 'Arms C', belt: 'Belt B' })
  assert.deepEqual(changed, { earthshaker: { belt: { style: 1 } } })
  assert.deepEqual(cust.earthshaker.arms, { style: 2 }, 'the input map must not be mutated')
  assert.deepEqual(dropStaleStyles(cust, 'earthshaker', armsAndBelt, { belt: 'Belt B' }), { earthshaker: { belt: { style: 1 } } })

  // A hero with no saved styles is left alone.
  assert.equal(dropStaleStyles(cust, 'zeus', { weapon: 'A' }, { weapon: 'B' }), cust)
})

test('restores legacy loadout keys and partitions mixed-case slots by stance', (t) => {
  const hero = 'antimage'
  const reopen = createTestStore(
    t,
    new Map([
      ['skinforge_hero_slots', JSON.stringify({ [hero]: { Weapon: 'Origins of Faith', Weapon_Persona_1: 'Wei Blades' } })],
      ['skinforge_hero_customizations', JSON.stringify({ [hero]: { Weapon_Persona_1: { style: 1 } } })],
      ['skinforge_hero_active_stance', JSON.stringify({ [hero]: 'persona' })],
      ['skinforge_ability_icons', JSON.stringify({ [hero]: { antimage_blink: 'axe_berserkers_call' } })]
    ])
  )

  const state = reopen()
  assert.equal(state().heroActiveStance[hero], 'persona')
  assert.deepEqual(state().heroSlots[hero], { weapon_persona_1: 'Wei Blades' })
  assert.deepEqual(state().heroStanceSlots[hero], {
    default: { weapon: 'Origins of Faith' },
    persona: { weapon_persona_1: 'Wei Blades' }
  })
  assert.deepEqual(state().heroCustomizations[hero], { weapon_persona_1: { style: 1 } })
  assert.deepEqual(state().heroAbilityIcons[hero], { antimage_blink: 'axe_berserkers_call' })
})

test('equipping a set replaces the active slots and resets styles even for the same items', (t) => {
  const reopen = createTestStore(t)
  const state = reopen()
  const hero = 'drow_ranger'
  const item = 'Sepulchral Stalker - Back'
  state().setHeroSlot(hero, 'back', item)
  state().setSlotCustomization(hero, 'back', { style: 1 })
  state().setHeroSlot(hero, 'taunt', 'Extra taunt')
  state().equipSet(hero, { id: 'stalker', name: 'Sepulchral Stalker', items: [{ slot: 'back', name: item }] })

  assert.deepEqual(state().heroSlots[hero], { back: item })
  assert.equal(state().heroCustomizations[hero]?.back, undefined)
  assert.deepEqual(reopen()().heroSlots[hero], { back: item })
  assert.equal(reopen()().heroCustomizations[hero]?.back, undefined)

  state().setSlotCustomization(hero, 'back', { style: 1 })
  state().setHeroSlot(hero, 'back', 'Tyrian Silent Wake')
  assert.equal(state().heroCustomizations[hero]?.back, undefined)
  state().setHeroSlot(hero, 'back', item)
  assert.equal(reopen()().heroCustomizations[hero]?.back, undefined)
})

test('selecting a reconnect dependent leaves the rest of the loadout untouched', (t) => {
  const reopen = createTestStore(t)
  const store = reopen()
  const hero = 'earthshaker'
  const head = 'Intergalactic Orbliterator - Head'
  const otherBelt = 'Belt of the Behemoth'

  store().setHeroSlot(hero, 'belt', otherBelt)
  store().setSlotCustomization(hero, 'belt', { style: 1 })
  store().setHeroSlot(hero, 'head', head)
  assert.deepEqual(reopen()().heroSlots[hero], { head, belt: otherBelt })
  assert.equal(store().heroCustomizations[hero]?.belt?.style, 1)

  store().resetHeroSlot(hero, 'belt')
  assert.deepEqual(store().heroSlots[hero], { head })
  store().applyPreset({ id: 'old', name: 'Old loadout', timestamp: 0, heroSlots: { [hero]: { head } } })
  assert.deepEqual(store().heroSlots[hero], { head })
  store().setHeroSlot(hero, 'belt', otherBelt)
  assert.deepEqual(reopen()().heroSlots[hero], { head, belt: otherBelt })
})

test('reconnect dependents and carriers do not replace or clear each other', (t) => {
  const state = createTestStore(t)()
  const hero = 'bane'
  state().setHeroSlot(hero, 'arms', 'Feasts of Fear - Arms')
  assert.equal(state().heroSlots[hero].arms, 'Feasts of Fear - Arms')
  assert.equal(state().heroSlots[hero].shoulder, undefined)
  state().setHeroSlot(hero, 'back', 'Cloth of Lucid Torment')
  assert.equal(state().heroSlots[hero].back, 'Cloth of Lucid Torment')
  assert.equal(state().heroSlots[hero].arms, 'Feasts of Fear - Arms')
  state().resetHeroSlot(hero, 'shoulder')
  assert.equal(state().heroSlots[hero].back, 'Cloth of Lucid Torment')
  assert.equal(state().heroSlots[hero].arms, 'Feasts of Fear - Arms')
})
