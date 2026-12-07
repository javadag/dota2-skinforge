import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseVdf } from '../src/main/services/modifier/vdf'
import { remapHeroPortraits, remapHeroPortraitCards } from '../src/main/services/assets/heroPortraits'
import { extractOverlayPortraitOverrides } from '../src/main/services/pipeline/stageOverlayPortraits'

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

test('extractOverlayPortraitOverrides ignores blocks excluded by patch onlyIds', () => {
  const patchText = `"items_game"
{
\t"items"
\t{
\t\t"100"
\t\t{
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier0"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"portrait_game"
\t\t\t\t\t"asset"\t\t"models/heroes/axe/axe.vmdl"
\t\t\t\t\t"modifier"
\t\t\t\t\t{
\t\t\t\t\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_CAPTURE"
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t\t"200"
\t\t{
\t\t\t"visuals"
\t\t\t{
\t\t\t\t"asset_modifier0"
\t\t\t\t{
\t\t\t\t\t"type"\t\t"portrait_game"
\t\t\t\t\t"asset"\t\t"models/heroes/lina/lina.vmdl"
\t\t\t\t\t"modifier"
\t\t\t\t\t{
\t\t\t\t\t\t"PortraitAnimationActivity"\t\t"ACT_DOTA_IDLE"
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t}
}
`
  const extracted = extractOverlayPortraitOverrides([{ text: patchText, onlyIds: new Set(['100']) }])
  assert.equal(extracted.byAsset.has('models/heroes/axe/axe.vmdl'), true)
  assert.equal(extracted.byAsset.has('models/heroes/lina/lina.vmdl'), false)
  assert.equal(extracted.byItemId.has('100'), true)
  assert.equal(extracted.byItemId.has('200'), false)
})
