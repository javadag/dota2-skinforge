/**
 * The armory tool: rebuild, validate, and repair `data/heroes_armory.json` and
 * `data/other_armory.json`.
 *
 * The armory is generated from the game's own `items_game.txt`:
 *
 *   { "<hero>": { tag, variant_default?, slots: [{ slot, title, empty_img?, mods: [
 *       { id, name, rarity?, img? } ] }], ... } }
 *
 * Item icons use the `image_inventory` path (`econ/items/...`), which is exactly the key the
 * the app bundles, so the renderer resolves them through `skinforge-icon://`.
 *
 * Style variants of one item are emitted as separate mods with a `- <style>` suffix and sorted
 * next to each other instead of being scattered by rarity.
 *
 * Modes:
 *
 *   npm run armory                 # rebuild from items_game.txt, then verify what it wrote
 *   npm run armory:check           # validate the shipped file against the schema; exit 1 on drift
 *   npm run armory:fix             # apply the safe repairs in place, then re-check
 *   npm run armory -- --dry-run    # same, without writing
 *
 * Every mode accepts `--items-game <path> --localization <path>` to use explicit schema files,
 * and build accepts `--out <path>` to write somewhere else.
 */

import fs from 'fs'

import { argValue, dataPath, hasFlag, loadSchema, resolveSchemaFiles, stringifyLikeFile } from './lib/schemaSource'
import {
  armoryEntryCount,
  armorySlotFor,
  collectArmoryFindings,
  schemaSlotForArmorySlot,
  type Armory,
  type ArmoryMod as Mod,
  type ArmoryOwner as HeroEntry,
  type ArmorySet,
  type ArmorySlot as Slot,
  type Finding
} from './lib/armoryCheck'
import { collectOtherArmoryFindings, otherArmoryEntryCount, syncOtherArmory, type OtherArmory } from './lib/otherArmory'
import { getCanonicalHero } from '../src/shared/constants/heroAliases'
import { loadHeroAttributes } from './lib/heroAttributes'
import { defaultFor, isPersonaSlot, type SchemaIndex, type SchemaItem } from '../src/main/services/modifier/schema'
import { getNode, getString, isNode, materializeDeep, type VdfNode } from '../src/main/services/modifier/vdf'
import { styleOptions } from '../src/main/services/modifier/visuals'

/** Presentation order for slots that are not already ordered by the previous armory. */
const SLOT_ORDER = [
  'weapon',
  'offhand_weapon',
  'head',
  'body_head',
  'neck',
  'shoulder',
  'armor',
  'arms',
  'gloves',
  'belt',
  'back',
  'legs',
  'tail',
  'misc',
  'mount',
  'summon',
  'shapeshift',
  'hero_base',
  'persona',
  'persona_head',
  'persona_shoulder',
  'persona_armor',
  'persona_arms',
  'persona_gloves',
  'persona_belt',
  'persona_back',
  'persona_legs',
  'persona_weapon',
  'persona_offhand_weapon',
  'persona_misc',
  'persona_mount',
  'persona_tail',
  'ambient_effects',
  'ability1',
  'ability2',
  'ability3',
  'ability4',
  'ability_ultimate',
  'voice'
]

const SLOT_TITLES: Record<string, string> = {
  head: 'Head',
  body_head: 'Head & Body',
  weapon: 'Weapon',
  offhand_weapon: 'Off-Hand Weapon',
  back: 'Back',
  arms: 'Arms',
  shoulder: 'Shoulder',
  belt: 'Belt',
  armor: 'Armor',
  legs: 'Legs',
  neck: 'Neck',
  gloves: 'Gloves',
  tail: 'Tail',
  misc: 'Misc',
  mount: 'Mount',
  summon: 'Summon',
  shapeshift: 'Shapeshift',
  hero_base: 'Base',
  persona: 'Persona',
  ambient_effects: 'Ambient FX',
  voice: 'Voice'
}

function titleFor(slot: string, previous?: Slot): string {
  if (previous?.title) return previous.title
  if (SLOT_TITLES[slot]) return SLOT_TITLES[slot]
  return slot
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function rarityOf(item: SchemaItem): string | undefined {
  const rarity = item.rarity.trim().toLowerCase()
  return rarity || undefined
}

function styleMods(schema: SchemaIndex, text: string, item: SchemaItem): Mod[] {
  const node = materializeDeep(text, item.entry.value as VdfNode)
  const visuals = getNode(node, 'visuals')
  const styles = styleOptions(schema, visuals, { excludeHidden: true })

  const base: Mod = { id: Number(item.id), name: item.name }
  const rarity = rarityOf(item)
  if (rarity) base.rarity = rarity
  if (item.image) base.img = item.image

  if (styles.length <= 1) return [base]

  const alternateIcons = visuals ? getNode(visuals, 'alternate_icons') : undefined
  const rows: Mod[] = []
  const seen = new Set<string>()
  for (const style of styles) {
    const mod: Mod = { ...base }
    if (style.index > 0) mod.name = `${item.name} - ${style.name}`
    const icon = alternateIcons && !alternateIcons.opaque ? getNode(alternateIcons, String(style.index)) : undefined
    const iconPath = icon ? getString(icon, 'icon_path') : undefined
    if (iconPath) mod.img = iconPath
    // Valve ships some styles that localize to one label and one skin — the three
    // "Vote Only" King of Vipers styles, for instance. The picker cannot tell those
    // apart, so only the first row survives; applying either resolves to the same skin.
    if (seen.has(mod.name)) continue
    seen.add(mod.name)
    rows.push(mod)
  }
  return rows
}

function buildSlots(schema: SchemaIndex, text: string, owner: string, previous?: HeroEntry): Slot[] {
  const bySlot = new Map<string, Array<{ base: string; style: number; mod: Mod }>>()

  for (const item of schema.items.values()) {
    if (!item.heroes.includes(owner)) continue
    // Defaults are represented by the UI's synthetic "Official Base" entry, and bundles are
    // containers rather than cosmetics.
    if (item.prefab !== 'wearable') continue
    if (/diretide shimmer costume/i.test(item.name)) continue
    const slot = armorySlotFor(item)
    if (!slot) continue
    if (!item.image) continue

    const mods = styleMods(schema, text, item)
    for (let i = 0; i < mods.length; i++) {
      const list = bySlot.get(slot) ?? []
      list.push({ base: item.name, style: i, mod: mods[i] })
      bySlot.set(slot, list)
    }
  }

  if (!bySlot.size) return []

  // Styles stay adjacent: sort by the base item name first, then by style index.
  for (const list of bySlot.values()) {
    list.sort((a, b) => a.base.localeCompare(b.base, 'en') || a.style - b.style || a.mod.name.localeCompare(b.mod.name, 'en'))
  }

  const previousOrder = new Map((previous?.slots ?? []).map((slot, index) => [slot.slot, index]))
  const previousSlots = new Map((previous?.slots ?? []).map((slot) => [slot.slot, slot]))

  const rank = (slot: string): number => {
    const existing = previousOrder.get(slot)
    if (existing !== undefined) return existing
    const known = SLOT_ORDER.indexOf(slot)
    return 1000 + (known === -1 ? 500 : known)
  }

  return [...bySlot.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en'))
    .map((slot) => {
      const prev = previousSlots.get(slot)
      const out: Slot = {
        slot,
        title: titleFor(slot, prev),
        mods: bySlot.get(slot)!.map((entry) => entry.mod)
      }
      // Hero-specific empty state: the default item's own icon for this slot.
      // Use the same bundled `econ/...` icon keys as cosmetic items.
      const fallback = defaultFor(schema, owner, schemaSlotForArmorySlot(slot))?.image
      if (fallback) out.empty_img = fallback
      return out
    })
}

function normalizeSetName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*-\s*bundle$/i, '')
    .replace(/\s+set$/i, '')
    .replace(/[^a-z0-9]/g, '')
}

function slugifySetId(owner: string, name: string, usedIds: ReadonlySet<string>): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
  const base = `${owner}_${slug || 'set'}`
  if (!usedIds.has(base)) return base
  let n = 2
  while (usedIds.has(`${base}_${n}`)) n++
  return `${base}_${n}`
}

/**
 * Discover new hero cosmetic sets from Valve `prefab: "bundle"` entries in `items_game.txt`.
 *
 * Existing sets from the previous armory are preserved untouched; this appends any new official
 * bundles whose pieces exist in the rebuilt `slots` and are not already represented.
 */
function discoverNewBundleSets(schema: SchemaIndex, text: string, owner: string, slots: Slot[], existingSets: ArmorySet[]): ArmorySet[] {
  const modSlotById = new Map<number, string>()
  for (const slot of slots) {
    for (const mod of slot.mods) modSlotById.set(mod.id, slot.slot)
  }

  const wearableByName = new Map<string, { id: number; slot: string }>()
  for (const item of schema.items.values()) {
    if (item.prefab !== 'wearable' || item.heroes.length !== 1 || item.heroes[0] !== owner) continue
    const id = Number(item.id)
    const slot = modSlotById.get(id)
    if (!slot) continue
    wearableByName.set(item.name.toLowerCase(), { id, slot })
  }

  const usedIds = new Set(existingSets.map((set) => set.id))
  const seenNames = new Set(existingSets.map((set) => normalizeSetName(set.name)))
  const seenPieceSets = existingSets.map((set) => new Set(set.items.map((piece) => piece.id)))
  const discovered: ArmorySet[] = []

  for (const item of schema.items.values()) {
    if (item.prefab !== 'bundle' || item.heroes.length !== 1 || item.heroes[0] !== owner) continue
    if (!item.image || item.image === 'econ/testitem_slot_empty' || item.image.startsWith('econ/bundles/')) continue
    if (/\s+pack$/i.test(item.name)) continue
    if (!isNode(item.entry.value)) continue
    materializeDeep(text, item.entry.value)

    const bundle = getNode(item.entry.value, 'bundle')
    if (!bundle || bundle.opaque) continue

    const pieces: ArmorySet['items'] = []
    const seenSlots = new Set<string>()
    for (const entry of bundle.entries) {
      const piece = wearableByName.get(entry.key.toLowerCase())
      if (piece && !seenSlots.has(piece.slot)) {
        seenSlots.add(piece.slot)
        pieces.push(piece)
      }
    }
    if (pieces.length < 3) continue

    const cleanName = item.name.replace(/\s*-\s*bundle$/i, '').trim()
    const normalized = normalizeSetName(cleanName)
    if (seenNames.has(normalized)) continue

    const pieceIds = new Set(pieces.map((piece) => piece.id))
    const alreadyCovered = seenPieceSets.some(
      (existing) =>
        (pieces.every((piece) => existing.has(piece.id)) && existing.size >= pieceIds.size) ||
        ([...existing].every((id) => pieceIds.has(id)) && pieceIds.size >= existing.size)
    )
    if (alreadyCovered) continue

    const id = slugifySetId(owner, cleanName, usedIds)
    const isPersona = pieces.some((piece) => isPersonaSlot(piece.slot))
    const newSet: ArmorySet = {
      id,
      name: cleanName,
      ...(item.rarity ? { rarity: item.rarity } : {}),
      img: item.image,
      ...(isPersona ? { isPersona: true } : {}),
      items: pieces
    }
    discovered.push(newSet)
    usedIds.add(id)
    seenNames.add(normalized)
    seenPieceSets.push(pieceIds)
  }

  return discovered
}

/** Remove every external URL from an armory entry, wherever it hides. */
function pruneExternal<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => pruneExternal(item)) as unknown as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (typeof child === 'string' && /^https?:\/\//i.test(child)) continue
      out[key] = pruneExternal(child)
    }
    return out as unknown as T
  }
  return value
}

function withoutExternalFields(entry: HeroEntry | undefined): Record<string, unknown> {
  const out = pruneExternal({ ...(entry ?? {}) }) as Record<string, unknown>
  // Hero art comes from `assets/heroes/<canonical>.png`, taunts come from the generated
  // `taunt` slot, and portrait metadata from the old dataset — none of it needs an
  // external image host. `empty_img` survives here only as Valve `econ/...` paths (http
  // variants are pruned above); the renderer loads them from the bundled icon pack.
  delete out.portrait
  delete out.taunt
  delete out.gamesets
  return out
}

const ARMORY_FILE = 'heroes_armory.json'
const OTHER_ARMORY_FILE = 'other_armory.json'

/** Read a data file, failing with an actionable message instead of a stack trace. */
function readJsonFile<T>(path: string, notFoundHint: string): { raw: string; value: T } {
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

function reportFindings(findings: Finding[]): number {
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
function checkArmory(schema: SchemaIndex): void {
  const armoryPath = dataPath(ARMORY_FILE)
  const otherPath = dataPath(OTHER_ARMORY_FILE)
  const { raw, value: armory } = readJsonFile<Armory>(armoryPath, 'Armory file (run `npm run armory` to generate it)')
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

  const reread = readJsonFile<Armory>(armoryPath, 'Armory file').value
  const rereadOther = readJsonFile<OtherArmory>(otherPath, 'Other armory file').value
  const remaining = [...collectArmoryFindings(reread, schema, gameAttributes), ...collectOtherArmoryFindings(rereadOther, schema)].filter(
    (finding) => finding.level === 'error'
  )
  console.log(`Re-check: ${remaining.length} problem(s) remaining.`)
  for (const finding of remaining) console.log(`  ERROR ${finding.where}: ${finding.message}`)
  process.exitCode = remaining.length > 0 ? 1 : 0
}

async function main(): Promise<void> {
  const files = await resolveSchemaFiles()
  if (!fs.existsSync(files.itemsGame)) throw new Error(`items_game.txt not found: ${files.itemsGame}`)
  const { schema, text } = loadSchema(files)

  if (hasFlag('--check') || hasFlag('--fix')) return checkArmory(schema)

  const armoryPath = dataPath(ARMORY_FILE)
  const { raw, value: previous } = readJsonFile<Armory>(armoryPath, 'Armory file (run `npm run armory` to generate it)')

  // The armory is its own roster: its keys are the heroes this build maintains, so a new
  // hero arrives as a stub entry here (see docs/extending-heroes-and-arcanas.md).
  const keyOf = (tag: string): string => tag.toLowerCase().replace(/[^a-z0-9]/g, '')

  const next: Armory = {}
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
    const carriedSets: ArmorySet[] = (prev.sets ?? []).map((set) => {
      const { isPersona, ...rest } = set
      return {
        ...rest,
        ...(isPersona ? { isPersona: true } : {}),
        items: (set.items ?? []).map((piece) => ({ ...piece, slot: piece.slot.toLowerCase() }))
      }
    })
    const discoveredSets = slots.length ? discoverNewBundleSets(schema, text, canonical, slots, carriedSets) : []
    const sets: ArmorySet[] = [...carriedSets, ...discoveredSets].sort((a, b) => a.name.localeCompare(b.name, 'en'))
    const attribute = gameAttributes.get(canonical) ?? prev.attribute
    const carried = withoutExternalFields(prev) as unknown as HeroEntry
    if (carried.tag === key) delete carried.tag
    if (attribute) carried.attribute = attribute

    if (!slots.length) {
      // A hero the installed schema knows nothing about keeps its old list rather than
      // vanishing from the picker.
      next[key] = { ...carried, sets }
      preserved.push(prev.tag ?? key)
      continue
    }

    next[key] = { ...carried, ...(prev.tag && prev.tag !== key ? { tag: prev.tag } : {}), slots, sets } as HeroEntry
  }

  const ordered = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b, 'en')))
  const count = (armory: Armory): number =>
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
