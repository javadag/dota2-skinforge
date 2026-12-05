import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseVdf } from '../src/main/services/modifier/vdf'
import { normalizePortraitGameModifiers, remapHeroPortraitCards, remapHeroPortraits } from '../src/main/services/assets/heroPortraits'

const SAMPLE_PORTRAITS = `"Portraits"
{
\t"models/heroes/axe/axe.vmdl"
\t{
\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_IDLE"
\t\t"cameras"
\t\t{
\t\t\t"default"
\t\t\t{
\t\t\t\t"PortraitPosition"\t\t"166.15 -166.83 60.25"
\t\t\t\t"PortraitAngles"\t\t"337.05 136.08 0.00"
\t\t\t}
\t\t}
\t}
\t"models/items/axe/ti9_jungle_axe/axe_bare.vmdl"
\t{
\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_CAPTURE"
\t\t"cameras"
\t\t{
\t\t\t"default"
\t\t\t{
\t\t\t\t"PortraitPosition"\t\t"178.332062 -90.087120 111.539337"
\t\t\t\t"PortraitAngles"\t\t"348.249969 158.479752 0.000000"
\t\t\t}
\t\t}
\t}
}
`

test('remapHeroPortraits copies the cosmetic model camera block onto the vanilla hero model key', () => {
  const result = remapHeroPortraits(SAMPLE_PORTRAITS, [
    {
      baseModel: 'models/heroes/axe/axe.vmdl',
      overrideModel: 'models/items/axe/ti9_jungle_axe/axe_bare.vmdl'
    }
  ])
  assert.ok(result, 'expected remapped portraits.txt buffer')
  const text = result.toString('utf8')
  const parsed = parseVdf(text)
  assert.equal(parsed.key, 'Portraits')
  assert.ok(text.includes('"PortraitPosition"\t\t"178.332062 -90.087120 111.539337"'))
  assert.ok(!text.includes('"PortraitPosition"\t\t"166.15 -166.83 60.25"'))
  assert.ok(text.includes('"ACT_DOTA_CAPTURE"'))
})

test('remapHeroPortraits inserts a portrait entry when the vanilla model has no explicit block', () => {
  const withoutBase = SAMPLE_PORTRAITS.replace(
    '\t"models/heroes/axe/axe.vmdl"\n\t{\n\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_IDLE"\n\t\t"cameras"\n\t\t{\n\t\t\t"default"\n\t\t\t{\n\t\t\t\t"PortraitPosition"\t\t"166.15 -166.83 60.25"\n\t\t\t\t"PortraitAngles"\t\t"337.05 136.08 0.00"\n\t\t\t}\n\t\t}\n\t}\n',
    ''
  )
  const result = remapHeroPortraits(withoutBase, [
    {
      baseModel: 'models/heroes/axe/axe.vmdl',
      overrideModel: 'models/items/axe/ti9_jungle_axe/axe_bare.vmdl'
    }
  ])
  assert.ok(result)
  const text = result.toString('utf8')
  const parsed = parseVdf(text)
  assert.equal(parsed.root.entries.length, 2)
  assert.ok(text.includes('"models/heroes/axe/axe.vmdl"'))
})

test('remapHeroPortraits returns null when no remaps match or override is missing', () => {
  assert.equal(remapHeroPortraits(SAMPLE_PORTRAITS, []), null)
  assert.equal(
    remapHeroPortraits(SAMPLE_PORTRAITS, [{ baseModel: 'models/heroes/axe/axe.vmdl', overrideModel: 'models/nonexistent.vmdl' }]),
    null
  )
})

test('remapHeroPortraits remaps both base and alternate root model keys to the same override', () => {
  const withAlt = SAMPLE_PORTRAITS.replace(
    '\t"models/items/axe/ti9_jungle_axe/axe_bare.vmdl"',
    '\t"models/heroes/axe/axe_arcana.vmdl"\n\t{\n\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_IDLE"\n\t\t"cameras"\n\t\t{\n\t\t\t"default"\n\t\t\t{\n\t\t\t\t"PortraitPosition"\t\t"118.36 -17.22 152.62"\n\t\t\t}\n\t\t}\n\t}\n\t"models/items/axe/ti9_jungle_axe/axe_bare.vmdl"'
  )
  const result = remapHeroPortraits(withAlt, [
    { baseModel: 'models/heroes/axe/axe.vmdl', overrideModel: 'models/items/axe/ti9_jungle_axe/axe_bare.vmdl' },
    { baseModel: 'models/heroes/axe/axe_arcana.vmdl', overrideModel: 'models/items/axe/ti9_jungle_axe/axe_bare.vmdl' }
  ])
  assert.ok(result)
  const text = result.toString('utf8')
  assert.ok(!text.includes('118.36 -17.22 152.62'))
  assert.ok(!text.includes('166.15 -166.83 60.25'))
})

test('remapHeroPortraitCards remaps npc_dota_hero_<hero> from model key, _persona1 key, or portraits.txt fallback', () => {
  const sampleCard = `"DOTACardPortraitInfo"
{
\t"DefaultActivity"\t\t"ACT_DOTA_CAPTURE"
\t"npc_dota_hero_phantom_assassin"
\t{
\t\t"cameras" { "default" { "PortraitPosition" "118.36 -17.22 152.62" } }
\t}
\t"models/heroes/phantom_assassin_persona/phantom_assassin_persona.vmdl"
\t{
\t\t"cameras" { "default" { "PortraitPosition" "140.89 -50.26 115.61" } }
\t}
\t"npc_dota_hero_invoker"
\t{
\t\t"cameras" { "default" { "PortraitPosition" "100 0 150" } }
\t}
\t"npc_dota_hero_invoker_persona1"
\t{
\t\t"cameras" { "default" { "PortraitPosition" "152.23 -46.26 79.13" } }
\t}
\t"npc_dota_hero_axe"
\t{
\t\t"cameras" { "default" { "PortraitPosition" "166.15 -166.83 60.25" } }
\t}
}
`
  const result = remapHeroPortraitCards(sampleCard, SAMPLE_PORTRAITS, [
    {
      hero: 'phantom_assassin',
      baseModel: 'models/heroes/phantom_assassin/phantom_assassin.vmdl',
      overrideModel: 'models/heroes/phantom_assassin_persona/phantom_assassin_persona.vmdl'
    },
    {
      hero: 'invoker',
      baseModel: 'models/heroes/invoker/invoker.vmdl',
      overrideModel: 'models/heroes/invoker_kid/invoker_kid.vmdl'
    },
    {
      hero: 'axe',
      baseModel: 'models/heroes/axe/axe.vmdl',
      overrideModel: 'models/items/axe/ti9_jungle_axe/axe_bare.vmdl'
    }
  ])
  assert.ok(result)
  const text = result.toString('utf8')
  const parsed = parseVdf(text)
  assert.equal(parsed.key, 'DOTACardPortraitInfo')
  assert.ok(!text.includes('118.36 -17.22 152.62'))
  assert.ok(!text.includes('100 0 150'))
  assert.ok(!text.includes('166.15 -166.83 60.25'))
  assert.ok(text.includes('140.89 -50.26 115.61'))
  assert.ok(text.includes('152.23 -46.26 79.13'))
  assert.ok(text.includes('178.332062 -90.087120 111.539337'))
})

test('remapHeroPortraits preserves the vanilla hero PortraitBackgroundTexture for reconnect safety', () => {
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
  const result = remapHeroPortraits(withBg, [
    {
      baseModel: 'models/heroes/windrunner/windrunner.vmdl',
      overrideModel: 'models/items/windrunner/windrunner_arcana/wr_arcana_base.vmdl'
    }
  ])
  assert.ok(result)
  const parsed = parseVdf(result.toString('utf8'))
  const baseEntry = parsed.root.entries.find((e) => e.key === 'models/heroes/windrunner/windrunner.vmdl')
  assert.ok(baseEntry && typeof baseEntry.value !== 'string')
  const bg = baseEntry.value.entries.find((e) => e.key === 'PortraitBackgroundTexture')?.value
  const act = baseEntry.value.entries.find((e) => e.key === 'PortraitAnimationActivity')?.value
  assert.equal(bg, 'materials/vgui/hud/heroportraits/portraitbackground_windrunner.vmat')
  assert.equal(act, 'ACT_DOTA_CAPTURE')
})

test('remapHeroPortraits restores vanilla PortraitBackgroundColor1..4 when switching away from a painted Persona texture', () => {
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
  assert.equal(get('PortraitBackgroundTexture'), 'materials/vgui/hud/heroportraits/portraitbackground_gradient_btm.vmat')
  assert.equal(get('PortraitBackgroundColor1'), '.5 .3 0')
  assert.equal(get('PortraitBackgroundColor2'), '1 0 0')
  assert.equal(get('PortraitBackgroundColor3'), '1 0 0')
  assert.equal(get('PortraitBackgroundColor4'), '.6 .1 0')
  assert.equal(get('PortraitAnimationActivity'), 'ACT_DOTA_CAPTURE')
})

test('remapHeroPortraits fixes washed-out white tint on tinted vanilla texture but preserves intentional custom colors', () => {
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
\t"PortraitBackgroundColor1"\t\t"1.000000 1.000000 1.000000"
\t"PortraitBackgroundColor2"\t\t"1.000000 1.000000 1.000000"
\t"PortraitBackgroundColor3"\t\t"1.000000 1.000000 1.000000"
\t"PortraitBackgroundColor4"\t\t"0.701961 0.090196 0.090196"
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
    { baseModel: 'models/heroes/dragon_knight/dragon_knight.vmdl', overrideModel: '', overrideBlock: dkOverrideBlock },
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
  assert.equal(dk('PortraitBackgroundColor1'), '.5 .3 0')
  assert.equal(dk('PortraitBackgroundColor2'), '1 0 0')

  const techies = entryOf('models/heroes/techies/techies.vmdl')
  assert.equal(techies('PortraitBackgroundColor1'), '1.000000 0.100000 0.100000')

  const invoker = entryOf('models/heroes/invoker/invoker.vmdl')
  assert.equal(invoker('PortraitBackgroundTexture'), 'materials/vgui/hud/heroportraits/portraitbackground_purple.vmat')
  assert.equal(invoker('PortraitBackgroundColor1'), undefined)
})

test('normalizePortraitGameModifiers fixes portrait_game background colors inside items_game.txt', () => {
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
\t}
}
`
  const out = normalizePortraitGameModifiers(itemsGame, stockPortraits, new Set(['732']))
  assert.ok(out.includes('"PortraitBackgroundColor1"\t\t".5 .3 0"'))
  assert.ok(out.includes('"PortraitBackgroundColor2"\t\t"1 0 0"'))
  assert.ok(!out.includes('"1.000000 1.000000 1.000000"'))
})
