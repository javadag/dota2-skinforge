import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getStyleOptionsByName, displayStyleOptions, styleVariantBaseName, styleThumbFor } from '../src/shared/armory/itemStyles'
import { armory, otherArmory, styleItems } from './helpers/armoryDataFixtures'

test('every style entry is a name the armory actually shows', () => {
  const rowNames = new Set<string>()
  for (const entry of [...Object.values(armory), ...Object.values(otherArmory)]) {
    for (const slot of entry.slots) for (const mod of slot.mods) rowNames.add(mod.name)
  }
  for (const key of Object.keys(styleItems)) {
    assert.ok(rowNames.has(key), `itemStyles["${key}"] matches no armory row â€” it can never be looked up`)
  }
})

test('every styled item is reachable from every armory row carrying it', () => {
  // A row is styled when any of its names has an entry; the lookup then has to reach it
  // from each of its sibling rows too (they share an id). plan.ts and selectionBuilder
  // both try the `style N` regex first, then fall back to getStyleOptionsByName.
  const nameToId = new Map<string, string>()
  const rowsById = new Map<string, Set<string>>()
  for (const entry of [...Object.values(armory), ...Object.values(otherArmory)]) {
    for (const slot of entry.slots) {
      for (const mod of slot.mods) {
        if (mod.id == null) continue
        const id = String(mod.id)
        nameToId.set(mod.name, id)
        const names = rowsById.get(id)
        if (names) names.add(mod.name)
        else rowsById.set(id, new Set([mod.name]))
      }
    }
  }

  const styledIds = new Set(
    Object.keys(styleItems)
      .map((name) => nameToId.get(name))
      .filter((id): id is string => Boolean(id))
  )
  assert.ok(styledIds.size > 0)

  for (const [id, names] of rowsById) {
    if (!styledIds.has(id)) continue
    for (const name of names) {
      const viaRegex = /style\s*(\d+)/i.test(name)
      assert.ok(
        viaRegex || getStyleOptionsByName(name).length > 0,
        `#${id} "${name}" has styles in the schema but no armory row can reach them`
      )
    }
  }
})

test('every styled armory row resolves through the UI style lookup', () => {
  // The lookup used to guard on the schema's owner name against the armory tag, which
  // rejected every multi-word hero (drow_ranger vs "drow ranger") and every persona slot
  // (weapon_persona_1 vs persona_weapon). It is name-only now; this locks that in.
  let checked = 0
  let withImg = 0
  for (const entry of [...Object.values(armory), ...Object.values(otherArmory)]) {
    for (const slot of entry.slots) {
      for (const mod of slot.mods) {
        const options = getStyleOptionsByName(mod.name)
        if (options.length === 0) continue
        checked++
        withImg += options.filter((option) => option.img).length
        assert.ok(
          displayStyleOptions(options).length > 0,
          `${entry.tag}/${slot.slot} "${mod.name}" has styles but displayStyleOptions returned empty`
        )
      }
    }
  }
  assert.ok(checked > 1000, `only ${checked} styled rows checked`)
  assert.ok(withImg > 2000, `only ${withImg} style options carry art â€” the alternate_icons extraction broke`)
})

test('loading screens never carry styles', () => {
  // clean:other drops the whole loadscreens category ("not supported"), which is what
  // keeps screen items out of the armory â€” and build:styles skips `loadscreen` slots on
  // top of that. If the category ever ships rows again, no screen name may pick up styles.
  assert.ok(!('loadscreens' in otherArmory), 'the loadscreens category must stay out of the armory')
  const loadscreenNames = new Set<string>()
  for (const entry of Object.values(otherArmory)) {
    for (const slot of entry.slots) {
      if (slot.slot !== 'loadscreen') continue
      for (const mod of slot.mods) loadscreenNames.add(mod.name)
    }
  }
  for (const name of loadscreenNames) {
    assert.ok(!(name in styleItems), `loading screen "${name}" has style entries â€” it must not`)
  }
})

test('style-variant rows collapse to their base card without losing anything', () => {
  // The picker hides `<base> - <style name>` rows because the dropdown on the equipped
  // card replaces them; every hidden row must keep its base visible in the same slot,
  // and set-piece rows like "Blightfall - Back" must never be classified as variants.
  let hidden = 0
  let keptDash = 0
  for (const entry of [...Object.values(armory), ...Object.values(otherArmory)]) {
    for (const slot of entry.slots) {
      const rowNames = new Set(slot.mods.map((mod) => mod.name))
      for (const mod of slot.mods) {
        const variantOf = styleVariantBaseName(mod.name)
        if (variantOf) {
          hidden++
          assert.ok(rowNames.has(variantOf), `${mod.name} collapses but its base ${variantOf} is not in ${slot.slot}`)
        } else if (mod.name.includes(' - ')) {
          keptDash++
        }
      }
    }
  }
  assert.ok(hidden > 600, `only ${hidden} rows classified as style variants`)
  assert.ok(keptDash > 2000, `only ${keptDash} set-piece/alias rows kept â€” the predicate is misfiring`)
  assert.equal(styleVariantBaseName('Blightfall - Back'), null)
})

test('styleThumbFor follows the saved style or the equipped variant name', () => {
  type StyleEntry = { styles: Array<{ index: number; name: string; img?: string }> }
  const entries = Object.entries(styleItems as Record<string, StyleEntry>)

  // An item with real art on at least two styles: the variant name implies its style...
  const withArt = entries.find(([, entry]) => entry.styles.filter((style) => style.img).length >= 2)
  assert.ok(withArt, 'expected at least one item with art on two styles')
  const [baseName, entry] = withArt
  const [styleA, styleB] = entry.styles.filter((style) => style.img)
  assert.equal(styleVariantBaseName(`${baseName} - ${styleB.name}`), baseName)
  assert.equal(styleThumbFor({}, 'test_hero', 'test_slot', `${baseName} - ${styleB.name}`), styleB.img)
  // ...and a saved choice wins over the default...
  assert.equal(styleThumbFor({ test_hero: { test_slot: { style: styleA.index } } }, 'test_hero', 'test_slot', baseName), styleA.img)
  // ...while an unstyled item has no choice and no override.
  assert.equal(styleThumbFor({ test_hero: { test_slot: { style: 0 } } }, 'test_hero', 'test_slot', 'Unstyled Item'), null)
})

test('set pieces that share a styled base do not inherit its styles', () => {
  // The Drow arcana's pieces ("Dread Retribution - Cape") share the arcana's prefix; an
  // eager dash fallback gave every piece the arcana's dropdown and its art.
  for (const name of ['Dread Retribution - Cape', 'Dread Retribution - Weapon', 'Planetfall - Belt', 'Feast of Abscession - Back']) {
    assert.equal(getStyleOptionsByName(name).length, 0, `${name} must not inherit the base's styles`)
  }
  // Real variant rows of the same base still resolve â€” including the courier's legacy
  // look rows, whose suffix is only contained in the schema's style name
  // ("Lefty - Linkens Sphere" vs "Lefty - Linken's Sphere Style Unlock").
  assert.ok(getStyleOptionsByName('Dread Retribution - Master of Madness').length > 0)
  assert.ok(getStyleOptionsByName('Lefty - Aegis of the Immortal').length > 0)
  assert.ok(styleThumbFor({}, 'drow ranger', 'hero_base', 'Dread Retribution - Master of Madness'))
})
