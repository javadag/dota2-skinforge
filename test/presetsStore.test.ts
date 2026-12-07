import test from 'node:test'
import assert from 'node:assert/strict'
import { isHeroPresetActive } from '../src/renderer/features/presets/state/readSavedPresets'
import { createTestStore } from './helpers/loadoutStoreFixture'

test('a preset persists its active loadouts and preserves the inactive stance', (t) => {
  const reopen = createTestStore(t)
  const state = reopen()
  state().setHeroSlot('antimage', 'weapon', 'Previous weapon')
  state().setHeroSlot('drow_ranger', 'back', 'Tyrian Silent Wake')
  state().setSlotCustomization('drow_ranger', 'back', { style: 1 })
  state().setHeroSlot('drow_ranger', 'head', 'Old Head')
  state().setSlotCustomization('drow_ranger', 'head', { style: 1 })
  state().setHeroSlot('axe', 'weapon', 'Old axe')
  const heroSlots = { antimage: { persona: 'Wei' }, drow_ranger: { back: 'Sepulchral Stalker - Back' } }
  state().applyPreset({ id: 'preset', name: 'Test preset', timestamp: 0, heroSlots })

  const restored = reopen()
  assert.deepEqual(state().heroSlots, heroSlots)
  assert.deepEqual(restored().heroSlots, heroSlots)
  assert.equal(restored().heroActiveStance.antimage, 'persona')
  assert.equal(restored().heroCustomizations.drow_ranger?.back, undefined)
  assert.equal(restored().heroCustomizations.drow_ranger?.head, undefined)
  assert.deepEqual(restored().heroStanceSlots.axe?.default, {})
  restored().setHeroActiveStance('antimage', 'default')
  assert.deepEqual(restored().heroSlots.antimage, { weapon: 'Previous weapon' })
})

test('ability icon overrides survive item changes and reloads, and presets restore cleared overrides', (t) => {
  const reopen = createTestStore(t)
  const state = reopen()
  const hero = 'drow ranger'
  const ability = 'drow_ranger_wave_of_silence'
  const icon = 'axe_berserkers_call'
  state().setAbilityIcon(hero, ability, icon)
  state().setHeroSlot(hero, 'back', 'Tyrian Silent Wake')
  state().addPreset('Icon loadout')
  assert.equal(reopen()().heroAbilityIcons[hero]?.[ability], icon)

  state().setAbilityIcon(hero, ability)
  assert.deepEqual(reopen()().heroAbilityIcons, {})
  state().applyPreset(state().presets[0])
  assert.equal(reopen()().heroAbilityIcons[hero]?.[ability], icon)
  state().resetHeroAbilityIcons(hero)
  assert.deepEqual(reopen()().heroAbilityIcons, {})
  assert.equal(state().heroSlots[hero].back, 'Tyrian Silent Wake')
  state().setAbilityIcon(hero, ability, icon)
  state().resetAllHeroSlots(hero)
  assert.deepEqual(reopen()().heroAbilityIcons, {})
})

test('hero presets save and restore a single hero loadout (slots, stance, styles, icons) without affecting other heroes', (t) => {
  const reopen = createTestStore(t)
  const state = reopen()
  const hero = 'antimage'
  const otherHero = 'drow_ranger'
  const ability = 'antimage_blink'
  const icon = 'axe_berserkers_call'

  // Configure another hero that must remain untouched when applying antimage presets.
  state().setHeroSlot(otherHero, 'back', 'Tyrian Silent Wake')
  state().setSlotCustomization(otherHero, 'back', { style: 1 })
  state().setAbilityIcon(otherHero, 'drow_ranger_wave_of_silence', 'axe_berserkers_call')

  // Configure default stance for antimage and save as a hero preset.
  state().setHeroSlot(hero, 'weapon', 'Origins of Faith')
  state().setSlotCustomization(hero, 'weapon', { style: 2 })
  state().setAbilityIcon(hero, ability, icon)
  state().addHeroPreset(hero, 'Classic AM')

  // Switch to persona stance, configure persona items + style, and save a second hero preset.
  state().setHeroActiveStance(hero, 'persona')
  state().setHeroSlot(hero, 'persona', 'The Disciple’s Path')
  state().setHeroSlot(hero, 'weapon_persona_1', 'Wei Blades')
  state().setSlotCustomization(hero, 'weapon_persona_1', { style: 1 })
  state().resetHeroAbilityIcons(hero)
  state().addHeroPreset(hero, 'Wei Build')

  // Reload from storage and verify both presets persisted.
  const reloaded = reopen()
  assert.equal(reloaded().heroPresets[hero]?.length, 2)
  const [weiPreset, classicPreset] = reloaded().heroPresets[hero]
  assert.equal(weiPreset.name, 'Wei Build')
  assert.equal(weiPreset.stance, 'persona')
  assert.equal(classicPreset.name, 'Classic AM')
  assert.equal(classicPreset.stance, 'default')

  // Applying Classic AM switches back to default stance, restores its style + icon,
  // preserves Wei's persona stance & style, and leaves drow_ranger untouched.
  reloaded().applyHeroPreset(hero, classicPreset)
  const afterClassic = reopen()
  assert.equal(afterClassic().heroActiveStance[hero], 'default')
  assert.deepEqual(afterClassic().heroSlots[hero], { weapon: 'Origins of Faith' })
  assert.equal(afterClassic().heroCustomizations[hero]?.weapon?.style, 2)
  assert.equal(afterClassic().heroCustomizations[hero]?.weapon_persona_1?.style, 1)
  assert.equal(afterClassic().heroAbilityIcons[hero]?.[ability], icon)
  assert.deepEqual(afterClassic().heroSlots[otherHero], { back: 'Tyrian Silent Wake' })
  assert.equal(afterClassic().heroCustomizations[otherHero]?.back?.style, 1)
  assert.equal(afterClassic().heroAbilityIcons[otherHero]?.drow_ranger_wave_of_silence, 'axe_berserkers_call')

  // Switching to Wei Build restores persona slots + style and clears antimage ability icons.
  afterClassic().applyHeroPreset(hero, weiPreset)
  const afterWei = reopen()
  assert.equal(afterWei().heroActiveStance[hero], 'persona')
  assert.deepEqual(afterWei().heroSlots[hero], { persona: 'The Disciple’s Path', weapon_persona_1: 'Wei Blades' })
  assert.equal(afterWei().heroCustomizations[hero]?.weapon_persona_1?.style, 1)
  assert.equal(afterWei().heroAbilityIcons[hero], undefined)

  // Deleting one preset removes only that entry; clearAllPresets clears remaining hero + global presets.
  afterWei().deleteHeroPreset(hero, classicPreset.id)
  assert.equal(reopen()().heroPresets[hero]?.length, 1)
  afterWei().addPreset('Global Snapshot')
  afterWei().clearAllPresets()
  assert.deepEqual(reopen()().presets, [])
  assert.deepEqual(reopen()().heroPresets, {})
})

test('full presets save and restore styles and prismatic colors, and deep-clone ability icons', (t) => {
  const reopen = createTestStore(t)
  const state = reopen()

  // Set up an inactive persona customization that should survive applying a default-stance preset.
  state().setHeroActiveStance('antimage', 'persona')
  state().setHeroSlot('antimage', 'weapon_persona_1', 'Wei Blades')
  state().setSlotCustomization('antimage', 'weapon_persona_1', { style: 1 })
  state().setHeroActiveStance('antimage', 'default')

  state().setHeroSlot('terrorblade', 'head', 'Fractal Horns of Inner Abysm')
  state().setSlotCustomization('terrorblade', 'head', { prismaticColor: '#00ff88' })
  state().setHeroSlot('drow_ranger', 'back', 'Tyrian Silent Wake')
  state().setSlotCustomization('drow_ranger', 'back', { style: 2 })
  state().setAbilityIcon('drow_ranger', 'drow_ranger_wave_of_silence', 'axe_berserkers_call')
  state().addPreset('Styled Snapshot')

  // Mutate active state after saving the preset.
  state().setSlotCustomization('terrorblade', 'head', { prismaticColor: '#ff0000' })
  state().setSlotCustomization('drow_ranger', 'back', { style: 0 })
  state().setAbilityIcon('drow_ranger', 'drow_ranger_wave_of_silence', 'pudge_meat_hook')

  // Reload from storage and re-apply the saved preset.
  const reloaded = reopen()
  assert.equal(reloaded().presets.length, 1)
  reloaded().applyPreset(reloaded().presets[0])

  const restored = reopen()
  assert.equal(restored().heroCustomizations.terrorblade?.head?.prismaticColor, '#00ff88')
  assert.equal(restored().heroCustomizations.drow_ranger?.back?.style, 2)
  assert.equal(restored().heroCustomizations.antimage?.weapon_persona_1?.style, 1)
  assert.equal(restored().heroAbilityIcons.drow_ranger?.drow_ranger_wave_of_silence, 'axe_berserkers_call')
})

test('isHeroPresetActive accounts for both style and prismaticColor', () => {
  const preset = {
    id: 'tb_1',
    name: 'Emerald TB',
    timestamp: 0,
    stance: 'default' as const,
    slots: { head: 'Fractal Horns of Inner Abysm' },
    customizations: { head: { prismaticColor: '#00ff88' } }
  }

  assert.equal(
    isHeroPresetActive(preset, 'default', { head: 'Fractal Horns of Inner Abysm' }, { head: { prismaticColor: '#00ff88' } }, undefined),
    true
  )
  assert.equal(
    isHeroPresetActive(preset, 'default', { head: 'Fractal Horns of Inner Abysm' }, { head: { prismaticColor: '#ff0000' } }, undefined),
    false
  )
  assert.equal(isHeroPresetActive(preset, 'default', { head: 'Fractal Horns of Inner Abysm' }, undefined, undefined), false)
})
