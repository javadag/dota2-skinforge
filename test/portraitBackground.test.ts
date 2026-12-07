import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseVdf } from '../src/main/services/modifier/vdf'
import { remapHeroPortraits, normalizePortraitGameModifiers } from '../src/main/services/assets/heroPortraits'

test('remapHeroPortraits keeps the vanilla background path only when a replacement .vmat_c is staged there', () => {
  const withBg = `"Portraits"
{
\t"models/heroes/windrunner/windrunner.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_windrunner.vmat"
\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_IDLE"
\t}
\t"models/items/windrunner/windrunner_arcana/wr_arcana_base.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_windrunner_arcana.vmat"
\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_CAPTURE"
\t}
}
`
  const staged = new Set(['materials/vgui/hud/heroportraits/portraitbackground_windrunner.vmat_c'])
  const withStaged = remapHeroPortraits(
    withBg,
    [
      {
        baseModel: 'models/heroes/windrunner/windrunner.vmdl',
        overrideModel: 'models/items/windrunner/windrunner_arcana/wr_arcana_base.vmdl'
      }
    ],
    { stagedBackgrounds: staged }
  )
  assert.ok(withStaged)
  const parsedStaged = parseVdf(withStaged.toString('utf8'))
  const stagedEntry = parsedStaged.root.entries.find((e) => e.key === 'models/heroes/windrunner/windrunner.vmdl')
  assert.ok(stagedEntry && typeof stagedEntry.value !== 'string')
  assert.equal(
    stagedEntry.value.entries.find((e) => e.key === 'PortraitBackgroundTexture')?.value,
    'materials/vgui/hud/heroportraits/portraitbackground_windrunner.vmat'
  )
  assert.equal(stagedEntry.value.entries.find((e) => e.key === 'PortraitAnimationActivity')?.value, 'ACT_DOTA_CAPTURE')

  const withoutStaged = remapHeroPortraits(withBg, [
    {
      baseModel: 'models/heroes/windrunner/windrunner.vmdl',
      overrideModel: 'models/items/windrunner/windrunner_arcana/wr_arcana_base.vmdl'
    }
  ])
  assert.ok(withoutStaged)
  const parsedDirect = parseVdf(withoutStaged.toString('utf8'))
  const directEntry = parsedDirect.root.entries.find((e) => e.key === 'models/heroes/windrunner/windrunner.vmdl')
  assert.ok(directEntry && typeof directEntry.value !== 'string')
  assert.equal(
    directEntry.value.entries.find((e) => e.key === 'PortraitBackgroundTexture')?.value,
    'materials/vgui/hud/heroportraits/portraitbackground_windrunner_arcana.vmat'
  )
})

test('remapHeroPortraits preserves painted Persona background texture and colors', () => {
  const dkPortraits = `"Portraits"
{
\t"models/heroes/dragon_knight/dragon_knight.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_gradient_btm.vmat"
\t\t"PortraitBackgroundColor1"\t\t".5 .3 0"
\t\t"PortraitBackgroundColor2"\t\t"1 0 0"
\t\t"PortraitBackgroundColor3"\t\t"1 0 0"
\t\t"PortraitBackgroundColor4"\t\t".6 .1 0"
\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_IDLE"
\t}
\t"models/heroes/dragon_knight_persona/dk_persona_base.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_davion.vmat"
\t\t"PortraitBackgroundColor1"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor2"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor3"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor4"\t\t"0.701961 0.090196 0.090196"
\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_CAPTURE"
\t}
}
`
  const result = remapHeroPortraits(dkPortraits, [
    {
      baseModel: 'models/heroes/dragon_knight/dragon_knight.vmdl',
      overrideModel: 'models/heroes/dragon_knight_persona/dk_persona_base.vmdl'
    }
  ])
  assert.ok(result)
  const parsed = parseVdf(result.toString('utf8'))
  const baseEntry = parsed.root.entries.find((e) => e.key === 'models/heroes/dragon_knight/dragon_knight.vmdl')
  assert.ok(baseEntry && typeof baseEntry.value !== 'string')
  const baseNode = baseEntry.value
  const get = (k: string) => baseNode.entries.find((e) => e.key === k)?.value
  assert.equal(get('PortraitBackgroundTexture'), 'materials/vgui/hud/heroportraits/portraitbackground_davion.vmat')
  assert.equal(get('PortraitBackgroundColor1'), '1.000000 1.000000 1.000000')
  assert.equal(get('PortraitBackgroundColor4'), '0.701961 0.090196 0.090196')
  assert.equal(get('PortraitAnimationActivity'), 'ACT_DOTA_CAPTURE')
})

test('remapHeroPortraits restores official painted Persona texture when overlay patch leaves white tint on vanilla texture', () => {
  const portraits = `"Portraits"
{
\t"models/heroes/dragon_knight/dragon_knight.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_gradient_btm.vmat"
\t\t"PortraitBackgroundColor1"\t\t".5 .3 0"
\t\t"PortraitBackgroundColor2"\t\t"1 0 0"
\t\t"PortraitBackgroundColor3"\t\t"1 0 0"
\t\t"PortraitBackgroundColor4"\t\t".6 .1 0"
\t}
\t"models/heroes/dragon_knight_persona/dk_persona_base.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_davion.vmat"
\t\t"PortraitBackgroundColor1"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor2"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor3"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor4"\t\t"0.701961 0.090196 0.090196"
\t}
\t"models/heroes/techies/techies.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_techies.vmat"
\t\t"PortraitBackgroundColor1"\t\t"1 .9 .8"
\t\t"PortraitBackgroundColor2"\t\t"1 1 1"
\t\t"PortraitBackgroundColor3"\t\t"1 1 1"
\t\t"PortraitBackgroundColor4"\t\t"1 .9 .8"
\t}
\t"models/heroes/invoker/invoker.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_purple.vmat"
\t}
\t"models/heroes/invoker_kid/invoker_kid.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_whiteexteriornight.vmat"
\t\t"PortraitBackgroundColor1"\t\t"0.5 0.5 0.5"
\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_CAPTURE"
\t}
}
`
  const dkOverrideBlock = `{
\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_gradient_btm.vmat"
\t"PortraitBackgroundColor1"\t\t".5 .3 0"
\t"PortraitBackgroundColor2"\t\t"1 0 0"
\t"PortraitBackgroundColor3"\t\t"1 0 0"
\t"PortraitBackgroundColor4"\t\t".6 .1 0"
\t"PortraitAnimationActivity"\t\t"ACT_DOTA_CAPTURE"
}`
  const techiesOverrideBlock = `{
\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_techies.vmat"
\t"PortraitBackgroundColor1"\t\t"1.000000 0.100000 0.100000"
\t"PortraitBackgroundColor2"\t\t"1.000000 .500000 0.000000"
\t"PortraitBackgroundColor3"\t\t"1.000000 .500000 0.000000"
\t"PortraitBackgroundColor4"\t\t"1.000000 0.900000 0.200000"
}`

  const result = remapHeroPortraits(portraits, [
    {
      baseModel: 'models/heroes/dragon_knight/dragon_knight.vmdl',
      overrideModel: 'models/heroes/dragon_knight_persona/dk_persona_base.vmdl',
      overrideBlock: dkOverrideBlock
    },
    {
      baseModel: 'models/heroes/dragon_knight/dragon_knight_persona/dk_persona_skinforge.vmdl',
      vanillaModel: 'models/heroes/dragon_knight/dragon_knight.vmdl',
      overrideModel: 'models/heroes/dragon_knight_persona/dk_persona_base.vmdl',
      overrideBlock: dkOverrideBlock
    },
    { baseModel: 'models/heroes/techies/techies.vmdl', overrideModel: '', overrideBlock: techiesOverrideBlock },
    { baseModel: 'models/heroes/invoker/invoker.vmdl', overrideModel: 'models/heroes/invoker_kid/invoker_kid.vmdl' }
  ])
  assert.ok(result)
  const parsed = parseVdf(result.toString('utf8'))
  const entryOf = (key: string) => {
    const e = parsed.root.entries.find((x) => x.key === key)
    assert.ok(e && typeof e.value !== 'string')
    const node = e.value
    return (k: string) => node.entries.find((x) => x.key === k)?.value
  }

  const dk = entryOf('models/heroes/dragon_knight/dragon_knight.vmdl')
  assert.equal(dk('PortraitBackgroundTexture'), 'materials/vgui/hud/heroportraits/portraitbackground_davion.vmat')
  assert.equal(dk('PortraitBackgroundColor1'), '1.000000 1.000000 1.000000')

  const dkAlias = entryOf('models/heroes/dragon_knight/dragon_knight_persona/dk_persona_skinforge.vmdl')
  assert.equal(dkAlias('PortraitBackgroundTexture'), 'materials/vgui/hud/heroportraits/portraitbackground_davion.vmat')
  assert.equal(dkAlias('PortraitBackgroundColor1'), '1.000000 1.000000 1.000000')

  const techies = entryOf('models/heroes/techies/techies.vmdl')
  assert.equal(techies('PortraitBackgroundColor1'), '1.000000 0.100000 0.100000')

  const invoker = entryOf('models/heroes/invoker/invoker.vmdl')
  assert.equal(invoker('PortraitBackgroundTexture'), 'materials/vgui/hud/heroportraits/portraitbackground_whiteexteriornight.vmat')
  assert.equal(invoker('PortraitBackgroundColor1'), '0.5 0.5 0.5')
})

test('normalizePortraitGameModifiers restores official Persona texture and preserves custom Arcana/Persona backgrounds', () => {
  const stockPortraits = `"Portraits"
{
\t"models/heroes/dragon_knight/dragon_knight.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_gradient_btm.vmat"
\t\t"PortraitBackgroundColor1"\t\t".5 .3 0"
\t\t"PortraitBackgroundColor2"\t\t"1 0 0"
\t\t"PortraitBackgroundColor3"\t\t"1 0 0"
\t\t"PortraitBackgroundColor4"\t\t".6 .1 0"
\t}
\t"models/heroes/dragon_knight_persona/dk_persona_base.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_davion.vmat"
\t\t"PortraitBackgroundColor1"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor2"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor3"\t\t"1.000000 1.000000 1.000000"
\t\t"PortraitBackgroundColor4"\t\t"0.701961 0.090196 0.090196"
\t}
\t"models/heroes/mirana/mirana.vmdl"
\t{
\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_moon.vmat"
\t\t"PortraitBackgroundColor1"\t\t".5 .5 .8"
\t}
}
`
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
\t\t\t\t\t"type"\t\t"portrait_game"
\t\t\t\t\t"asset"\t\t"models/heroes/dragon_knight/dragon_knight.vmdl"
\t\t\t\t\t"modifier"
\t\t\t\t\t{
\t\t\t\t\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_gradient_btm.vmat"
\t\t\t\t\t\t"PortraitBackgroundColor1"\t\t"1.000000 1.000000 1.000000"
\t\t\t\t\t\t"PortraitBackgroundColor2"\t\t"1.000000 1.000000 1.000000"
\t\t\t\t\t\t"PortraitBackgroundColor3"\t\t"1.000000 1.000000 1.000000"
\t\t\t\t\t\t"PortraitBackgroundColor4"\t\t"0.701961 0.090196 0.090196"
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t\t"733"
\t\t{
\t\t\t"name"\t\t"Mirana's Persona"
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"portrait_game"
\t\t\t\t\t"asset"\t\t"models/heroes/mirana/mirana.vmdl"
\t\t\t\t\t"modifier"
\t\t\t\t\t{
\t\t\t\t\t\t"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_nightsilver.vmat"
\t\t\t\t\t\t"PortraitBackgroundColor1"\t\t"1.000000 1.000000 1.000000"
\t\t\t\t\t\t"PortraitBackgroundColor2"\t\t"1.000000 1.000000 1.000000"
\t\t\t\t\t\t"PortraitBackgroundColor3"\t\t"1.000000 1.000000 1.000000"
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t}
}
`
  const officialModelByAsset = new Map([
    ['models/heroes/dragon_knight/dragon_knight.vmdl', 'models/heroes/dragon_knight_persona/dk_persona_base.vmdl']
  ])
  const out = normalizePortraitGameModifiers(itemsGame, stockPortraits, new Set(['732', '733']), { officialModelByAsset })
  assert.ok(out.includes('"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_davion.vmat"'))
  assert.ok(out.includes('"PortraitBackgroundTexture"\t\t"materials/vgui/hud/heroportraits/portraitbackground_nightsilver.vmat"'))
  assert.ok(out.includes('"1.000000 1.000000 1.000000"'))

  // Without an official cosmetic model, falls back to vanilla tint colors so white-on-gradient is avoided.
  const fallbackOut = normalizePortraitGameModifiers(itemsGame, stockPortraits, new Set(['732']))
  assert.ok(fallbackOut.includes('"PortraitBackgroundColor1"\t\t".5 .3 0"'))
})
