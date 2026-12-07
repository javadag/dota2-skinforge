import fs from 'fs'
import path from 'path'
import { buildItemIndex, readItemsGame } from './itemIdIndex'
import { resolveSchemaFiles, hasFlag } from '../lib/schemaSource'
import { type Catalog, type Stats, DROP_CATEGORIES, cleanCategory } from './cleanOtherArmoryEntries'

const CATALOG_PATH = path.resolve(__dirname, '../../data/other_armory.json')

async function main(): Promise<void> {
  const { itemsGame } = await resolveSchemaFiles()
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8')) as Catalog
  const index = buildItemIndex(readItemsGame(itemsGame))

  const stats: Stats = {
    categories: 0,
    droppedCategories: 0,
    slots: 0,
    mods: 0,
    slotsMerged: 0,
    duplicatesDropped: 0,
    namesFixed: 0,
    droppedItems: 0,
    droppedByCategory: {}
  }

  for (const [tag, category] of Object.entries(catalog)) {
    if (DROP_CATEGORIES.has(tag)) {
      delete catalog[tag]
      stats.droppedCategories++
      continue
    }
    stats.categories++
    cleanCategory(tag, category, index, stats)
  }

  const dryRun = hasFlag('--dry-run')
  if (!dryRun) {
    fs.writeFileSync(CATALOG_PATH, JSON.stringify(catalog) + '\n', 'utf8')
  }

  console.log(
    `${dryRun ? '[dry-run] Would clean' : 'Cleaned'} ${stats.categories} categories in ${path.relative(process.cwd(), CATALOG_PATH)} (dropped ${stats.droppedCategories})`
  )
  console.log(`  slots: ${stats.slots} (${stats.slotsMerged} merged), items kept: ${stats.mods}`)
  console.log(`  apostrophes restored: ${stats.namesFixed}, duplicate items dropped: ${stats.duplicatesDropped}`)
  console.log(`  items without a schema id dropped: ${stats.droppedItems}`)
  for (const [tag, count] of Object.entries(stats.droppedByCategory)) {
    console.log(`    ${tag}: ${count}`)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
