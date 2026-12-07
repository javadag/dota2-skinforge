import { ITEMS_GAME_VPK_PATH } from '../../src/main/services/dota/vpkFormat'
import fs from 'fs'
import path from 'path'
import { detectDotaPath } from '../../src/main/services/dota/dotaService'
import { type AssetReceipt, receiptFor } from '../../src/main/services/assets/assetReceipt'
import { buildSchema } from '../../src/main/services/modifier/schema'
import { loadIndex, readEntry } from '../../src/main/services/dota/vpkService'
import { scanCatalog, listPrepared } from './scanItemAssets'

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(name)
  if (i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1]
  return fallback
}

const flag = (name: string): boolean => process.argv.includes(name)

const dotaDir = arg('--dota') ?? detectDotaPath()

if (!dotaDir) throw new Error('Dota 2 not detected; pass --dota <dir>.')

const vpk = arg('--vpk') ?? path.join(dotaDir, 'dota', 'pak01_dir.vpk')

const index = loadIndex(vpk)

const cache = new Map<string, Buffer | null>()

const options = { index, cache }

function printReceipt(r: AssetReceipt): void {
  console.log(`\n${r.item.id}  ${r.item.name}   (${r.item.hero} / ${r.item.slot})`)
  console.log(`   delivery: ${r.kind}`)
  if (r.kind === 'prepared') {
    console.log('   NOTE: swaps the hero body. A copied file will not animate — this needs an')
    console.log('         authored model (mesh merged onto the hero skeleton, own animations).')
  }
  console.log(`   lands on block ${r.target.id} "${r.target.name}"`)
  console.log(`   ${r.files.length} files`)
  for (const f of r.files) {
    const status = f.source ? 'ok     ' : 'MISSING'
    const dest = f.dest === f.source ? f.dest : `${f.dest}  <-  ${f.source ?? '(not found)'}`
    console.log(`   ${status} ${f.kind.padEnd(9)} ${dest}`)
  }
  if (r.spawns.length) {
    console.log(`   spawns (no vanilla file to replace): ${r.spawns.length}`)
    for (const s of r.spawns) console.log(`      ${s.present ? 'ok     ' : 'MISSING'} ${s.modifier}`)
  }
  if (r.missing.length) console.log(`   ${r.missing.length} unresolved`)
}

function main(): void {
  const schemaBytes = readEntry(index, ITEMS_GAME_VPK_PATH)
  if (!schemaBytes) throw new Error('items_game.txt not found in the archive')
  const schemaText = schemaBytes.toString('utf-8')
  const schema = buildSchema(schemaText)

  if (flag('--scan')) {
    scanCatalog(schemaText)
    return
  }

  if (flag('--prepared')) {
    listPrepared(schemaText)
    return
  }

  const one = arg('--item')
  if (one) {
    const r = receiptFor(schemaText, one, options, schema)
    if (!r) throw new Error(`item ${one} not in items_game`)
    if (flag('--json')) console.log(JSON.stringify(r, null, 2))
    else printReceipt(r)
    return
  }

  if (!flag('--all')) throw new Error('Pass --item <id>, --all or --scan.')

  const catalog = JSON.parse(fs.readFileSync(path.join('data', 'cosmetic-assets.json'), 'utf-8')) as {
    items: Record<string, { name: string }>
  }
  let checked = 0
  let totalFiles = 0
  let totalMissing = 0
  let totalSpawns = 0
  const bad: string[] = []

  for (const id of Object.keys(catalog.items)) {
    const r = receiptFor(schemaText, id, options, schema)
    if (!r) continue
    checked++
    totalFiles += r.files.length
    totalMissing += r.missing.length
    totalSpawns += r.spawns.length
    if (r.missing.length) bad.push(`${r.item.name}: ${r.missing.slice(0, 3).join(', ')}${r.missing.length > 3 ? ' ...' : ''}`)
  }

  console.log(`checked ${checked} cosmetics`)
  console.log(`  files they actually need : ${totalFiles}`)
  console.log(`  spawn effects (no vanilla file to replace) : ${totalSpawns}`)
  console.log(`  unresolved files : ${totalMissing}`)
  if (bad.length) {
    console.log('\nitems with unresolved files:')
    for (const line of bad) console.log('  ' + line)
  }
}

main()
