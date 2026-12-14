import './helpers/loadCatalog'
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { listCategories, listHeroes } from '../src/shared/armory/armoryCatalog'
import { normalizeSearchText, scoreCatalogEntry, searchGlobalArmory } from '../src/shared/armory/globalSearch'
import { getCanonicalHero } from '../src/shared/armory/heroAliases'
import { HERO_SEARCH_ALIASES } from '../src/shared/armory/heroSearchAliases'

test('every key in HERO_SEARCH_ALIASES matches a hero in the catalog', () => {
  const heroTags = new Set(listHeroes().map((hero) => hero.tag))
  for (const tag of Object.keys(HERO_SEARCH_ALIASES)) {
    assert.ok(heroTags.has(tag), `HERO_SEARCH_ALIASES key "${tag}" is not in heroes_armory.json`)
  }
})

test('normalizeSearchText is case-insensitive and strips periods and extra spaces', () => {
  assert.equal(normalizeSearchText('PA'), 'pa')
  assert.equal(normalizeSearchText('p.a.'), 'pa')
  assert.equal(normalizeSearchText('  K.O.T.L.  '), 'kotl')
  assert.equal(normalizeSearchText('  phantom   assassin  '), 'phantom assassin')
  assert.equal(normalizeSearchText('...'), '')
})

test('searching hero abbreviations and nicknames returns the expected hero', () => {
  const heroes = listHeroes()
  const categories = listCategories()

  const cases: [string, string][] = [
    ['am', 'antimage'],
    ['pa', 'phantom assassin'],
    ['PA', 'phantom assassin'],
    ['p.a.', 'phantom assassin'],
    ['  p. a.  ', 'phantom assassin'],
    ['mortred', 'phantom assassin'],
    ['pl', 'phantom lancer'],
    ['ta', 'templar assassin'],
    ['lanaya', 'templar assassin'],
    ['qop', 'queen of pain'],
    ['kotl', 'keeper of the light'],
    ['k.o.t.l.', 'keeper of the light'],
    ['od', 'outworld devourer'],
    ['np', 'natures prophet'],
    ['furion', 'natures prophet'],
    ['sf', 'shadow fiend'],
    ['rhasta', 'shadow shaman'],
    ['bs', 'bloodseeker'],
    ['bh', 'bounty hunter'],
    ['gondar', 'bounty hunter'],
    ['dr', 'drow ranger'],
    ['drow', 'drow ranger'],
    ['fv', 'faceless void'],
    ['void', 'faceless void'],
    ['ld', 'lone druid'],
    ['druid', 'lone druid'],
    ['sylla', 'lone druid'],
    ['wk', 'wraith king'],
    ['cw', 'clockwerk'],
    ['clock', 'clockwerk'],
    ['sb', 'spirit breaker'],
    ['bara', 'spirit breaker'],
    ['ns', 'night stalker'],
    ['balanar', 'night stalker'],
    ['lc', 'legion commander'],
    ['ds', 'dark seer'],
    ['dw', 'dark willow'],
    ['sd', 'shadow demon'],
    ['sky', 'skywrath mage'],
    ['sm', 'skywrath mage'],
    ['ww', 'winter wyvern'],
    ['wd', 'witch doctor'],
    ['aa', 'ancient apparition'],
    ['ogre', 'ogre magi']
  ]

  for (const [query, expectedTag] of cases) {
    const results = searchGlobalArmory(query, heroes, categories, 10)
    assert.ok(results.length > 0, `expected results for "${query}"`)
    assert.equal(results[0].kind, 'entry', `expected top result for "${query}" to be a catalog entry`)
    assert.equal(results[0].entry.tag, expectedTag, `expected "${query}" to rank "${expectedTag}" first`)
  }
})

test('exact alias matches rank above prefix and loose substring matches', () => {
  const heroes = listHeroes()
  const byTag = new Map(heroes.map((hero) => [hero.tag, hero]))

  // "pa": Phantom Assassin (exact alias) > Pangolier (prefix)
  const paScore = scoreCatalogEntry(byTag.get('phantom assassin')!, 'pa')
  const pangoScore = scoreCatalogEntry(byTag.get('pangolier')!, 'pa')
  assert.ok(paScore > pangoScore, `expected PA (${paScore}) to outrank Pangolier (${pangoScore})`)

  // "am": Anti-Mage (exact alias) > Shadow Shaman (substring "shaman")
  const amScore = scoreCatalogEntry(byTag.get('antimage')!, 'am')
  const shamanScore = scoreCatalogEntry(byTag.get('shadow shaman')!, 'am')
  assert.ok(amScore > shamanScore, `expected Anti-Mage (${amScore}) to outrank Shadow Shaman (${shamanScore})`)

  // "ss": Shadow Shaman (exact alias) > Phantom Assassin (substring "assassin")
  const ssScore = scoreCatalogEntry(byTag.get('shadow shaman')!, 'ss')
  const assassinScore = scoreCatalogEntry(byTag.get('phantom assassin')!, 'ss')
  assert.ok(ssScore > assassinScore, `expected Shadow Shaman (${ssScore}) to outrank Phantom Assassin (${assassinScore})`)

  // "dr": Drow Ranger (exact alias) > Lone Druid (word prefix "druid")
  const drScore = scoreCatalogEntry(byTag.get('drow ranger')!, 'dr')
  const druidScore = scoreCatalogEntry(byTag.get('lone druid')!, 'dr')
  assert.ok(drScore > druidScore, `expected Drow Ranger (${drScore}) to outrank Lone Druid (${druidScore})`)
})

test('short search aliases do not alter canonical schema resolution', () => {
  assert.equal(getCanonicalHero('pa'), 'pa')
  assert.equal(getCanonicalHero('am'), 'am')
  assert.equal(getCanonicalHero('kotl'), 'kotl')
})
