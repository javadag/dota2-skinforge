/**
 * Dynamic Prismatic Gem recoloring pass for supported Arcanas (e.g. Terrorblade).
 *
 * Recolors staged `*_skinforge.vpcf_c` particle wrappers and Valve's stock `.vmat_c`
 * materials (base Arcana + any equipped Terrorblade cosmetic using `g_vDetail1ColorTint`)
 * in a single batch invocation of `wearable-merger.exe --recolor-kv3`, with disk caching.
 */

import { execFile } from 'child_process'
import fs from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { promisify } from 'util'
import { getPrismaticConfigById, hexToRgb, normalizeHexColor } from '../../../../shared/armory/prismaticGems'
import { getAssetCacheDir, getWearableMergerPath } from '../../app/appPaths'
import type { VpkIndex, VpkPackEntry } from '../../dota/vpkService'
import { collectPrismaticJobs, type RecolorJob } from './collectPrismaticJobs'

const execFileAsync = promisify(execFile)

/** Bump when the binary recoloring logic changes so stale cached files are regenerated. */
const PRISMATIC_CACHE_VERSION = 'v5'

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

interface PrismaticRecolorResult {
  applied: boolean
  hex?: string
  recoloredCount: number
  cacheHits: number
}

const getWearableMerger = (): string | undefined => getWearableMergerPath()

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

  const jobs = collectPrismaticJobs(stagedEntries, stock, options.equippedParticleRoots, colorCacheDir)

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
