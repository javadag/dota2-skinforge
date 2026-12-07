import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import './helpers/loadCatalog'
import assetsData from '../data/cosmetic-assets.json'
import reconnectRulesData from '../data/reconnect-rules.json'
import packagesData from '../data/cosmetic-packages.json'
import { requiredPackageFiles } from '../scripts/assets/cosmeticPackages'
import type { CosmeticAssetsManifest } from '../src/main/services/assets/cosmeticAssets'
import { listHeroes } from '../src/shared/armory/armoryCatalog'
import { CATEGORY_SVG_MAP } from '../src/renderer/utils/slotSvgIcons'
import { getCanonicalHero } from '../src/shared/armory/heroAliases'
import type { ReconnectRule } from '../src/shared/armory/reconnectRules'
import { armory, otherArmory } from './helpers/armoryDataFixtures'
export { armory, otherArmory, styleItems } from './helpers/armoryDataFixtures'

test('reconnect overrides have unique hero/slot identities and valid preferred hosts', () => {
  const rules = reconnectRulesData.reconnectRules as ReconnectRule[]
  const identities = new Set<string>()
  for (const rule of rules) {
    const identity = `${getCanonicalHero(rule.hero)}/${rule.slot}`
    assert.ok(!identities.has(identity), `Duplicate reconnect override ${identity}`)
    identities.add(identity)
    if (rule.preferredHosts) {
      assert.ok(rule.preferredHosts.length > 0, `${identity} has empty preferredHosts`)
      assert.ok(
        rule.preferredHosts.every((host) => typeof host === 'string' && host.length > 0 && host !== rule.slot),
        `${identity} has invalid preferredHosts`
      )
    }
  }
})

const packagesManifest = packagesData as unknown as { version?: number; packages: Record<string, unknown> }

const packages = packagesManifest.packages

const assetGroups = new Set(requiredPackageFiles(assetsData as unknown as CosmeticAssetsManifest).keys())

test('the hero list is derived from the armory and stays searchable by alias', () => {
  const heroes = listHeroes()
  assert.equal(new Set(heroes.map((hero) => hero.tag)).size, heroes.length, 'duplicate hero tag')
  assert.deepEqual(
    new Set(heroes.map((hero) => hero.tag)),
    new Set(Object.keys(armory)),
    'listHeroes() disagrees with the armory it is derived from'
  )

  for (const hero of heroes) {
    assert.ok(hero.name, `${hero.tag} has no display name`)
    for (const alias of hero.alias ?? []) {
      assert.notEqual(alias, hero.tag, `${hero.tag} lists itself as an alias`)
      assert.equal(getCanonicalHero(alias), getCanonicalHero(hero.tag), `${hero.tag}: alias "${alias}" resolves to a different hero`)
    }
  }

  // The one real alias in HERO_ALIASES â€” the derivation must not lose it.
  const antimage = heroes.find((hero) => hero.tag === 'antimage')
  assert.deepEqual(antimage?.alias, ['anti-mage'])
  assert.ok(heroes.length > 120, `only ${heroes.length} heroes`)
})

test('every hero carries a primary attribute the UI can filter on', () => {
  const valid = new Set(['str', 'agi', 'int', 'uni'])
  let checked = 0
  for (const [hero, entry] of Object.entries(armory)) {
    assert.ok(valid.has(entry.attribute ?? ''), `${hero}: attribute is ${JSON.stringify(entry.attribute)}`)
    checked++
  }
  // Which attribute each hero has is the game's business (`npm run armory:check` compares
  // against it); what matters here is that none is missing or malformed.
  assert.ok(checked > 120, `only ${checked} heroes checked`)
})

test('every set in the armory points at slots and items the armory has', () => {
  let setsChecked = 0
  let piecesChecked = 0
  for (const [hero, entry] of Object.entries(armory)) {
    const slots = new Map(entry.slots.map((slot) => [slot.slot, slot]))
    for (const set of entry.sets ?? []) {
      assert.ok(set.img, `${hero}/${set.id} has no set image (the picker renders it from the bundled icon pack)`)
      assert.ok(set.items.length > 0, `${hero}/${set.id} has no pieces`)
      for (const piece of set.items) {
        const slot = slots.get(piece.slot)
        assert.ok(slot, `${hero}/${set.id}: slot "${piece.slot}" does not exist`)
        assert.ok(
          slot.mods.some((mod) => mod.id === piece.id),
          `${hero}/${set.id}: #${piece.id} is not in slot "${piece.slot}"`
        )
        piecesChecked++
      }
      setsChecked++
    }
  }
  assert.ok(setsChecked > 1900, `only ${setsChecked} sets found`)
  assert.ok(piecesChecked > 9500, `only ${piecesChecked} pieces found`)
})

test('every category entry carries its own display metadata and slots', () => {
  const entries = Object.entries(otherArmory)
  assert.equal(entries.length, 15, `expected the 15 shipped categories, got ${entries.length}`)

  const seen = new Set<string>()
  for (const [key, entry] of entries) {
    const tag = entry.tag ?? key
    assert.ok(!seen.has(tag), `duplicate category tag ${tag}`)
    seen.add(tag)
    assert.ok(entry.name, `${tag} has no display name`)
    assert.ok(entry.img, `${tag} has no icon`)
    assert.ok(entry.g === 'world' || entry.g === 'interface', `${tag} has unexpected group ${JSON.stringify(entry.g)}`)
    assert.ok(entry.slots.length > 0, `${tag} has no slots`)
    for (const slot of entry.slots) assert.ok(slot.mods.length > 0, `${tag}.${slot.slot} is empty`)
  }
})

test('every referenced category SVG ships in assets/categories', () => {
  // default.svg was referenced by three components and the SVG map while not existing â€”
  // the browser only shows that on error paths, so nothing else catches it.
  const targets = [...Object.values(CATEGORY_SVG_MAP), ...Object.values(otherArmory).map((entry) => entry.img)]
  for (const target of targets) {
    assert.ok(target, 'empty asset target')
    assert.ok(fs.existsSync(path.resolve(__dirname, '..', target.replace(/^\.\.\//, ''))), `${target} is referenced but missing`)
  }
})

test('every asset group has a package, and every package has a group', () => {
  for (const name of Object.keys(packages)) {
    assert.ok(assetGroups.has(name), `package "${name}" has no cosmetic-assets group â€” nothing can ever request it`)
  }
  // Prepared release manifests (version >= 2) must cover every referenced group;
  // version 1 manifests allow unsynced local groups while work is in progress.
  if ((packagesManifest.version ?? 1) >= 2) {
    for (const group of assetGroups) {
      assert.ok(packages[group], `asset group "${group}" has no package to download`)
    }
  }
})

test('armory rows are well formed: no empty slots, no missing ids, no duplicate rows', () => {
  for (const [hero, entry] of Object.entries(armory)) {
    // An empty slot list is legitimate: it means this schema knows no wearables for the
    // hero yet (kez and largo are in that state today).
    assert.ok(Array.isArray(entry.slots), `${hero} has no slots array`)
    for (const slot of entry.slots) {
      assert.ok(slot.slot, `${hero} has a slot without a name`)
      assert.ok(slot.mods.length > 0, `${hero}.${slot.slot} is empty`)
      const seen = new Set<string>()
      for (const mod of slot.mods) {
        assert.equal(typeof mod.id, 'number', `${hero}.${slot.slot}: "${mod.name}" has no item id`)
        assert.ok(mod.name, `${hero}.${slot.slot} has an item without a name`)
        const key = `${mod.id}:${mod.name}`
        assert.ok(!seen.has(key), `${hero}.${slot.slot} lists #${mod.id} "${mod.name}" twice`)
        seen.add(key)
      }
    }
  }
})
