import fs from 'fs'
import { resolveSchemaFiles, loadSchema, hasFlag, dataPath, argValue, stringifyLikeFile } from '../lib/schemaSource'
import type { ArmorySetDef } from '../../src/shared/armory/armory.types'
import { collectArmoryFindings } from './armoryCheck'
import type { HeroesArmoryJson, HeroArmoryJsonEntry } from './armoryCatalog.types'
import { type OtherArmory, syncOtherArmory, otherArmoryEntryCount, collectOtherArmoryFindings } from './otherArmory'
import { getCanonicalHero } from '../../src/shared/armory/heroAliases'
import { loadHeroAttributes } from './heroAttributes'
import { buildSlots } from './buildArmorySlots'
import { discoverNewBundleSets } from './discoverArmorySets'
import { withoutExternalFields } from './pruneArmoryFields'
import { checkArmory, readJsonFile, reportFindings } from './checkArmoryCatalog'
import { ARMORY_FILE, OTHER_ARMORY_FILE } from './armoryFileNames'

async function main(): Promise<void> {
  const files = await resolveSchemaFiles()
  if (!fs.existsSync(files.itemsGame)) throw new Error(`items_game.txt not found: ${files.itemsGame}`)
  const { schema, text } = loadSchema(files)

  if (hasFlag('--check') || hasFlag('--fix')) return checkArmory(schema)

  const armoryPath = dataPath(ARMORY_FILE)
  const { raw, value: previous } = readJsonFile<HeroesArmoryJson>(armoryPath, 'Armory file (run `npm run armory` to generate it)')

  // The armory is its own roster: its keys are the heroes this build maintains, so a new
  // hero arrives as a stub entry here (see docs/extending-heroes-and-arcanas.md).
  const keyOf = (tag: string): string => tag.toLowerCase().replace(/[^a-z0-9]/g, '')

  const next: HeroesArmoryJson = {}
  const preserved: string[] = []
  // The game's own `AttributePrimary` is the only source for a hero's attribute, and the
  // armory carries it from here on (items_game.txt has no attribute data at all).
  const gameAttributes = loadHeroAttributes(Object.keys(previous).map((key) => getCanonicalHero(previous[key].tag ?? key)))

  for (const key of Object.keys(previous)) {
    const prev = previous[key]
    const canonical = getCanonicalHero(prev.tag ?? key)
    const slots = buildSlots(schema, text, canonical, prev)
    // Set membership travels with the armory: pieces are {slot, id} rows into `slots`.
    // The carried rows predate slot-id normalization, so re-key them to the rebuilt list
    // (Valve once wrote item_slot "Legs" with a capital L).
    const carriedSets: ArmorySetDef[] = (prev.sets ?? []).map((set) => {
      const { isPersona, ...rest } = set
      return {
        ...rest,
        ...(isPersona ? { isPersona: true } : {}),
        items: (set.items ?? []).map((piece) => ({ ...piece, slot: piece.slot.toLowerCase() }))
      }
    })
    const discoveredSets = slots.length ? discoverNewBundleSets(schema, text, canonical, slots, carriedSets) : []
    const sets: ArmorySetDef[] = [...carriedSets, ...discoveredSets].sort((a, b) => a.name.localeCompare(b.name, 'en'))
    const attribute = gameAttributes.get(canonical) ?? prev.attribute
    const carried = withoutExternalFields(prev) as unknown as HeroArmoryJsonEntry
    if (carried.tag === key) delete carried.tag
    if (attribute) carried.attribute = attribute

    if (!slots.length) {
      // A hero the installed schema knows nothing about keeps its old list rather than
      // vanishing from the picker.
      next[key] = { ...carried, sets }
      preserved.push(prev.tag ?? key)
      continue
    }

    next[key] = { ...carried, ...(prev.tag && prev.tag !== key ? { tag: prev.tag } : {}), slots, sets } as HeroArmoryJsonEntry
  }

  const ordered = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b, 'en')))
  const count = (armory: HeroesArmoryJson): number =>
    Object.values(armory).reduce((sum, hero) => sum + (hero.slots ?? []).reduce((n, slot) => n + slot.mods.length, 0), 0)
  const setCount = Object.values(ordered).reduce((sum, hero) => sum + (hero.sets?.length ?? 0), 0)

  console.log(`schema:  ${schema.items.size} items, ${schema.defaults.size} owners`)
  console.log(`heroes:  ${Object.keys(ordered).length} written`)
  if (preserved.length) console.log(`  kept previous list for: ${preserved.join(', ')}`)
  console.log(`entries: ${count(previous)} (was) -> ${count(ordered)} (now)`)
  console.log(`sets:    ${setCount}`)

  const sample = ['lina', 'legion commander', 'tidehunter']
  for (const name of sample) {
    const key = Object.keys(ordered).find((k) => keyOf(k) === keyOf(name))
    if (!key) continue
    const hero = ordered[key]
    const slots = hero.slots ?? []
    const flat = slots.map((slot) => `${slot.slot}=${slot.mods.length}`).join(' ')
    console.log(`\n${key}: ${flat}`)
    const arcana = slots
      .flatMap((slot) => slot.mods.map((mod) => ({ slot: slot.slot, mod })))
      .filter(({ mod }) => mod.rarity === 'arcana' || mod.rarity === 'persona')
    for (const { slot, mod } of arcana.slice(0, 6)) console.log(`  ${slot}: ${mod.id} ${mod.name} [${mod.rarity}]`)

    const withStyles = slots.flatMap((slot) => slot.mods.filter((mod) => mod.name.includes(' - ')))
    if (withStyles.length) {
      console.log(
        `  style variants kept together: ${withStyles
          .slice(0, 4)
          .map((m) => m.name)
          .join(' | ')}`
      )
    }
  }

  const target = argValue('--out') ?? armoryPath
  const otherPath = dataPath(OTHER_ARMORY_FILE)
  const { raw: otherRaw, value: previousOther } = readJsonFile<OtherArmory>(otherPath, 'Other armory file')
  const { next: nextOther, added: addedOther, deduped: dedupedOther } = syncOtherArmory(previousOther, schema)

  console.log(
    `\nother:   ${otherArmoryEntryCount(previousOther)} (was) -> ${otherArmoryEntryCount(nextOther)} (now) (+${addedOther.length} discovered, -${dedupedOther} duplicate style rows collapsed)`
  )
  for (const entry of addedOther) {
    console.log(`  + [${entry.category}/${entry.slot}] #${entry.mod.id} ${entry.mod.name}`)
  }

  const findings = [...collectArmoryFindings(ordered, schema, gameAttributes), ...collectOtherArmoryFindings(nextOther, schema)]
  const errors = reportFindings(findings)
  if (errors > 0) {
    console.log('\nRefusing to write: the rebuilt armory does not match the schema (see above).')
    process.exitCode = 1
    return
  }

  if (hasFlag('--dry-run')) {
    console.log('\n--dry-run: nothing written.')
    return
  }

  fs.writeFileSync(target, stringifyLikeFile(raw, ordered, ARMORY_FILE, { allowRewrite: true }), 'utf-8')
  console.log(`\nWrote ${target}`)
  if (!argValue('--out') && (addedOther.length > 0 || dedupedOther > 0)) {
    fs.writeFileSync(otherPath, stringifyLikeFile(otherRaw, nextOther, OTHER_ARMORY_FILE, { allowRewrite: true }), 'utf-8')
    console.log(`Wrote ${otherPath}`)
  }
  console.log('Verified: armory matches the schema.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
