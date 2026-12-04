/**
 * Dynamic Prismatic Gem recoloring pass for supported Arcanas (e.g. Terrorblade).
 *
 * Recolors staged `*_skinforge.vpcf_c` particle wrappers and Valve's stock `.vmat_c`
 * materials (base Arcana + any equipped Terrorblade cosmetic using `g_vDetail1ColorTint`)
 * in a single batch invocation of `wearable-merger.exe --recolor-kv3`, with disk caching.
 */

import { execFile } from 'child_process'
import { createHash } from 'crypto'
import fs from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { promisify } from 'util'
import { getPrismaticConfigById, hexToRgb, normalizeHexColor } from '../../../../shared/armory/prismaticGems'
import { getAppRoot, getAssetCacheDir } from '../../app/appPaths'
import { readVpkEntry, type VpkIndex, type VpkPackEntry } from '../../dota/vpkService'

const execFileAsync = promisify(execFile)

/** Bump when the binary recoloring logic changes so stale cached files are regenerated. */
const PRISMATIC_CACHE_VERSION = 'v5'

const VMAT_REF_PATTERN = /materials\/models\/(?:items|heroes)\/terrorblade\/[a-z0-9_./-]+\.vmat/gi
const VPCF_REF_PATTERN = /particles\/econ\/items\/terrorblade\/[a-z0-9_./-]+\.vpcf/gi

const TERRORBLADE_BASE_MATERIALS: ReadonlyArray<{ stock: string; destinations: readonly string[] }> = [
  {
    stock: 'materials/models/heroes/terrorblade/terrorblade_arcana_color.vmat_c',
    destinations: [
      'materials/models/heroes/terrorblade/terrorblade_arcana_color.vmat_c',
      'skinforge/materials/terrorblade/arcana/base/terrorblade_arcana_color_skinforge.vmat_c'
    ]
  },
  {
    stock: 'materials/models/heroes/terrorblade/weapon_color.vmat_c',
    destinations: ['materials/models/heroes/terrorblade/weapon_color.vmat_c']
  },
  {
    stock: 'materials/models/heroes/terrorblade/demon_color.vmat_c',
    destinations: ['materials/models/heroes/terrorblade/demon_color.vmat_c']
  }
]

export interface PrismaticRecolorOptions {
  /** Resolved item IDs in the current selection. */
  resolvedIds: ReadonlySet<number>
  /** Item ID -> user-chosen `#RRGGBB` color (falls back to item's official default gem). */
  prismaticColors: ReadonlyMap<number, string>
  /** Staged VPK entries map (mutated in place with recolored buffers). */
  stagedEntries: Map<string, VpkPackEntry>
  /** Valve stock VPK index used to read original `.vmat_c` and `.vpcf_c` assets. */
  stock: VpkIndex
  /** Optional root `.vpcf` paths from equipped Terrorblade cosmetics whose CP15 children should be recolored. */
  equippedParticleRoots?: Iterable<string>
  /** Pipeline warnings array. */
  warnings: string[]
  /** Optional overrides for unit tests. */
  toolPath?: string
  cacheDir?: string
}

export interface PrismaticRecolorResult {
  applied: boolean
  hex?: string
  recoloredCount: number
  cacheHits: number
}

interface RecolorJob {
  kind: 'vpcf' | 'vmat'
  sourceBytes: Buffer
  destinations: readonly string[]
  cachePath: string
  onlyIfTintable?: boolean
  onlyIfPrismaticCp15?: boolean
}

const sha256Hex = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

function getWearableMerger(): string | undefined {
  if (process.platform !== 'win32' || process.arch !== 'x64') return undefined
  if (process.resourcesPath) {
    const bundled = path.join(process.resourcesPath, 'tools', 'wearable-merger.exe')
    if (fs.existsSync(bundled)) return bundled
  }
  const tool = path.join(getAppRoot(), '.cache', 'wearable-merger', 'wearable-merger.exe')
  return fs.existsSync(tool) ? tool : undefined
}

function readStagedBytes(entry: VpkPackEntry): Buffer | null {
  if (Buffer.isBuffer(entry.source)) return entry.source
  try {
    return fs.readFileSync(entry.source)
  } catch {
    return null
  }
}

function collectEquippedTerrorbladeMaterials(stagedEntries: ReadonlyMap<string, VpkPackEntry>): Set<string> {
  const refs = new Set<string>()
  for (const [key, entry] of stagedEntries) {
    if (!key.endsWith('.vmdl_c')) continue
    if (!key.includes('terrorblade')) continue
    const bytes = readStagedBytes(entry)
    if (!bytes) continue
    const text = bytes.toString('latin1')
    for (const match of text.matchAll(VMAT_REF_PATTERN)) {
      const vmatPath = `${match[0].toLowerCase()}_c`
      refs.add(vmatPath)
    }
  }
  return refs
}

function collectTransitiveStockParticles(
  roots: Iterable<string>,
  stagedEntries: ReadonlyMap<string, VpkPackEntry>,
  stock: VpkIndex
): Map<string, Buffer> {
  const visited = new Map<string, Buffer>()
  const queue: string[] = []
  const enqueue = (raw: string): void => {
    const clean = raw.replace(/\\/g, '/').toLowerCase()
    const compiled = clean.endsWith('.vpcf_c') ? clean : `${clean}_c`
    if (!visited.has(compiled)) queue.push(compiled)
  }

  for (const root of roots) enqueue(root)

  while (queue.length) {
    const current = queue.shift()!
    if (visited.has(current)) continue
    const staged = stagedEntries.get(current)
    const bytes = (staged ? readStagedBytes(staged) : null) ?? readVpkEntry(stock, current, { fallbackCompiled: false })
    if (!bytes) continue
    visited.set(current, bytes)
    const text = bytes.toString('latin1')
    for (const match of text.matchAll(VPCF_REF_PATTERN)) {
      enqueue(match[0])
    }
  }
  return visited
}

function pruneCacheFolders(cacheRoot: string, keepColorDir: string, maxFolders = 10): void {
  try {
    const entries = fs
      .readdirSync(cacheRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        const full = path.join(cacheRoot, d.name)
        return { name: d.name, full, mtime: fs.statSync(full).mtimeMs }
      })
      .sort((a, b) => b.mtime - a.mtime)

    for (const dir of entries.slice(maxFolders)) {
      if (dir.name === keepColorDir) continue
      fs.rmSync(dir.full, { recursive: true, force: true })
    }
  } catch {
    // Cache pruning is best-effort.
  }
}

export async function recolorPrismaticAssets(options: PrismaticRecolorOptions): Promise<PrismaticRecolorResult> {
  const { resolvedIds, prismaticColors, stagedEntries, stock, warnings } = options

  // Find active prismatic-capable item (currently Terrorblade Arcana 5957).
  let activeId: number | null = null
  let activeHex: string | null = null
  for (const id of resolvedIds) {
    const config = getPrismaticConfigById(id)
    if (!config) continue
    activeId = id
    activeHex = normalizeHexColor(prismaticColors.get(id)) ?? config.defaultHex
    break
  }

  if (activeId === null || !activeHex) {
    return { applied: false, recoloredCount: 0, cacheHits: 0 }
  }

  const tool = options.toolPath ?? getWearableMerger()
  if (!tool || !fs.existsSync(tool)) {
    warnings.push('Terrorblade Prismatic color could not be applied (wearable-merger.exe not found); using base overlay color.')
    return { applied: false, hex: activeHex, recoloredCount: 0, cacheHits: 0 }
  }

  const rgb = hexToRgb(activeHex)
  const hexKey = activeHex.slice(1)
  const cacheRoot = options.cacheDir ?? path.join(getAssetCacheDir(), '.prismatic-cache')
  const colorCacheDir = path.join(cacheRoot, `${PRISMATIC_CACHE_VERSION}_${hexKey}`)
  fs.mkdirSync(colorCacheDir, { recursive: true })

  const jobs: RecolorJob[] = []
  const seenDestinations = new Set<string>()

  const addJob = (
    kind: 'vpcf' | 'vmat',
    sourceBytes: Buffer,
    destinations: readonly string[],
    flags: { onlyIfTintable?: boolean; onlyIfPrismaticCp15?: boolean } = {}
  ): void => {
    const uniqueDests = destinations.filter((dst) => {
      const k = dst.replace(/\\/g, '/').toLowerCase()
      if (seenDestinations.has(k)) return false
      seenDestinations.add(k)
      return true
    })
    if (!uniqueDests.length) return
    const hash = sha256Hex(sourceBytes).slice(0, 16)
    const cachePath = path.join(colorCacheDir, `${kind}_${hash}.${kind}_c`)
    jobs.push({ kind, sourceBytes, destinations: uniqueDests, cachePath, ...flags })
  }

  // 1. All staged Terrorblade particle wrappers (m_ConstantColor controls children).
  for (const [key, entry] of stagedEntries) {
    const isWrapper = key.startsWith('skinforge/particles/terrorblade/') && key.endsWith('_skinforge.vpcf_c')
    if (!isWrapper) continue
    const bytes = readStagedBytes(entry)
    if (bytes) addJob('vpcf', bytes, [entry.vpkPath])
  }

  // 1b. Stock Valve Terrorblade cosmetic particles (Arcana eyes/mouth, TI8 back orbs, etc.)
  // walked transitively and recolored whenever a child uses Valve's CP15 Prismatic Gem hook.
  const particleRoots = new Set<string>([
    'particles/units/heroes/hero_terrorblade/terrorblade_ambient_eyes.vpcf_c',
    ...(options.equippedParticleRoots ?? [])
  ])
  const stockParticles = collectTransitiveStockParticles(particleRoots, stagedEntries, stock)
  for (const [vpcfPath, bytes] of stockParticles) {
    if (vpcfPath === 'particles/units/heroes/hero_terrorblade/terrorblade_ambient_eyes.vpcf_c') continue
    addJob('vpcf', bytes, [vpcfPath], { onlyIfPrismaticCp15: true })
  }

  // 2. Base Terrorblade Arcana materials directly from Valve's stock VPK.
  for (const baseMat of TERRORBLADE_BASE_MATERIALS) {
    const stockBytes = readVpkEntry(stock, baseMat.stock, { fallbackCompiled: false })
    if (stockBytes) {
      addJob('vmat', stockBytes, baseMat.destinations, { onlyIfTintable: true })
    }
  }

  // 3. Compatible equipped Terrorblade cosmetic materials from Valve's stock VPK.
  const equippedVmats = collectEquippedTerrorbladeMaterials(stagedEntries)
  for (const vmatPath of equippedVmats) {
    if (seenDestinations.has(vmatPath)) continue
    const stockBytes = readVpkEntry(stock, vmatPath, { fallbackCompiled: false })
    if (stockBytes) {
      addJob('vmat', stockBytes, [vmatPath], { onlyIfTintable: true })
    }
  }

  if (!jobs.length) {
    return { applied: false, hex: activeHex, recoloredCount: 0, cacheHits: 0 }
  }

  const missed: Array<{ job: RecolorJob; index: number }> = []
  let cacheHits = 0

  const stageDestinations = (destinations: readonly string[], bytes: Buffer): void => {
    for (const dst of destinations) {
      const clean = dst.replace(/\\/g, '/')
      stagedEntries.set(clean.toLowerCase(), { vpkPath: clean, source: bytes })
    }
  }

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i]
    if (fs.existsSync(job.cachePath)) {
      try {
        const cached = fs.readFileSync(job.cachePath)
        stageDestinations(job.destinations, cached)
        cacheHits++
        continue
      } catch {
        // Fall through to regenerate.
      }
    }
    missed.push({ job, index: i })
  }

  if (missed.length) {
    const tempDir = await fs.promises.mkdtemp(path.join(tmpdir(), 'skinforge-prismatic-'))
    try {
      const batchJobs: Array<{
        kind: 'vpcf' | 'vmat'
        input: string
        output: string
        onlyIfTintable?: boolean
        onlyIfPrismaticCp15?: boolean
      }> = []
      for (const { job, index } of missed) {
        const input = path.join(tempDir, `in_${index}.${job.kind}_c`)
        const output = path.join(tempDir, `out_${index}.${job.kind}_c`)
        await fs.promises.writeFile(input, job.sourceBytes)
        batchJobs.push({
          kind: job.kind,
          input,
          output,
          ...(job.onlyIfTintable ? { onlyIfTintable: true } : {}),
          ...(job.onlyIfPrismaticCp15 ? { onlyIfPrismaticCp15: true } : {})
        })
      }
      const manifestPath = path.join(tempDir, 'manifest.json')
      await fs.promises.writeFile(manifestPath, JSON.stringify({ rgb, jobs: batchJobs }))

      await execFileAsync(tool, ['--recolor-kv3', manifestPath], { windowsHide: true, timeout: 30_000 })

      for (let i = 0; i < missed.length; i++) {
        const { job } = missed[i]
        if (!fs.existsSync(batchJobs[i].output)) continue
        const outBytes = await fs.promises.readFile(batchJobs[i].output)
        stageDestinations(job.destinations, outBytes)
        try {
          await fs.promises.writeFile(job.cachePath, outBytes)
        } catch {
          // Best-effort cache write.
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      warnings.push(`Terrorblade Prismatic recolor failed (${msg}); using base overlay color.`)
      return { applied: false, hex: activeHex, recoloredCount: cacheHits, cacheHits }
    } finally {
      await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {})
    }
  }

  pruneCacheFolders(cacheRoot, `${PRISMATIC_CACHE_VERSION}_${hexKey}`)
  return { applied: true, hex: activeHex, recoloredCount: jobs.length, cacheHits }
}
