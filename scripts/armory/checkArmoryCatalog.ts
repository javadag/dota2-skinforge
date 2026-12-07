import fs from 'fs'
import { dataPath, hasFlag, stringifyLikeFile } from '../lib/schemaSource'
import { armoryEntryCount, collectArmoryFindings } from './armoryCheck'
import type { ArmoryCheckFinding, HeroesArmoryJson } from './armoryCatalog.types'
import { type OtherArmory, otherArmoryEntryCount, collectOtherArmoryFindings } from './otherArmory'
import { getCanonicalHero } from '../../src/shared/armory/heroAliases'
import { loadHeroAttributes } from './heroAttributes'
import { type SchemaIndex } from '../../src/main/services/modifier/schema'
import { ARMORY_FILE, OTHER_ARMORY_FILE } from './armoryFileNames'

/** Read a data file, failing with an actionable message instead of a stack trace. */
export function readJsonFile<T>(path: string, notFoundHint: string): { raw: string; value: T } {
  if (!fs.existsSync(path)) throw new Error(`${notFoundHint} not found: ${path}`)
  const raw = fs.readFileSync(path, 'utf-8')
  try {
    return { raw, value: JSON.parse(raw) as T }
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error
    })
  }
}

export function reportFindings(findings: ArmoryCheckFinding[]): number {
  const errors = findings.filter((finding) => finding.level === 'error')
  const infos = findings.filter((finding) => finding.level === 'info')
  if (errors.length > 0) {
    console.log(`\n${errors.length} problem${errors.length === 1 ? '' : 's'}:`)
    for (const finding of errors) console.log(`  ERROR ${finding.where}\n        ${finding.message}`)
  }
  if (infos.length > 0) {
    console.log(`\n${infos.length} informational note${infos.length === 1 ? '' : 's'} (never modified):`)
    for (const finding of infos) console.log(`  note  ${finding.where}: ${finding.message}`)
  }
  return errors.length
}

/** `--check` / `--fix`: validate the shipped armories against the schema, optionally repairing them. */
export function checkArmory(schema: SchemaIndex): void {
  const armoryPath = dataPath(ARMORY_FILE)
  const otherPath = dataPath(OTHER_ARMORY_FILE)
  const { raw, value: armory } = readJsonFile<HeroesArmoryJson>(armoryPath, 'Armory file (run `npm run armory` to generate it)')
  const { raw: otherRaw, value: otherArmory } = readJsonFile<OtherArmory>(otherPath, 'Other armory file')
  const gameAttributes = loadHeroAttributes(Object.keys(armory).map((key) => getCanonicalHero(armory[key].tag ?? key)))

  console.log(`schema:  ${schema.items.size} items, ${schema.defaults.size} owners`)
  console.log(`armory:  ${Object.keys(armory).length} owners, ${armoryEntryCount(armory)} items`)
  console.log(`other:   ${Object.keys(otherArmory).length} categories, ${otherArmoryEntryCount(otherArmory)} items`)

  const heroFindings = collectArmoryFindings(armory, schema, gameAttributes)
  const otherFindings = collectOtherArmoryFindings(otherArmory, schema)
  const findings = [...heroFindings, ...otherFindings]
  const errors = reportFindings(findings)
  const fix = hasFlag('--fix')

  if (!fix) {
    if (errors > 0) {
      console.log('\nRun `npm run armory:fix` to repair these.')
      process.exitCode = 1
    } else {
      console.log('\nArmory matches the schema.')
    }
    return
  }

  if (errors === 0) {
    console.log('\nNothing to repair.')
    return
  }
  const heroRepairable = heroFindings.filter((finding) => finding.level === 'error' && finding.repair)
  const otherRepairable = otherFindings.filter((finding) => finding.level === 'error' && finding.repair)
  const totalRepairable = heroRepairable.length + otherRepairable.length
  if (totalRepairable === 0) {
    console.log('\nNothing repairable to do; rebuild with `npm run armory`.')
    process.exitCode = 1
    return
  }
  if (hasFlag('--dry-run')) {
    console.log(`\n--dry-run: would repair ${totalRepairable} finding(s); nothing written.`)
    process.exitCode = 1
    return
  }

  if (heroRepairable.length > 0) {
    for (const finding of heroRepairable) finding.repair?.()
    try {
      fs.writeFileSync(armoryPath, stringifyLikeFile(raw, armory, ARMORY_FILE), 'utf-8')
    } catch (error) {
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}\nInspect the findings above; \`npm run armory\` rebuilds the file from scratch.`,
        { cause: error }
      )
    }
    console.log(`\nRepaired ${heroRepairable.length} hero finding(s); wrote ${armoryPath}`)
  }

  if (otherRepairable.length > 0) {
    for (const finding of otherRepairable) finding.repair?.()
    fs.writeFileSync(otherPath, stringifyLikeFile(otherRaw, otherArmory, OTHER_ARMORY_FILE, { allowRewrite: true }), 'utf-8')
    console.log(`\nRepaired ${otherRepairable.length} non-hero finding(s); wrote ${otherPath}`)
  }

  const reread = readJsonFile<HeroesArmoryJson>(armoryPath, 'Armory file').value
  const rereadOther = readJsonFile<OtherArmory>(otherPath, 'Other armory file').value
  const remaining = [...collectArmoryFindings(reread, schema, gameAttributes), ...collectOtherArmoryFindings(rereadOther, schema)].filter(
    (finding) => finding.level === 'error'
  )
  console.log(`Re-check: ${remaining.length} problem(s) remaining.`)
  for (const finding of remaining) console.log(`  ERROR ${finding.where}: ${finding.message}`)
  process.exitCode = remaining.length > 0 ? 1 : 0
}
