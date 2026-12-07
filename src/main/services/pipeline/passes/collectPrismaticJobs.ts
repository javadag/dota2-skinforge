import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'
import { readVpkEntry, type VpkIndex, type VpkPackEntry } from '../../dota/vpkService'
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

export interface RecolorJob {
  kind: 'vpcf' | 'vmat'
  sourceBytes: Buffer
  destinations: readonly string[]
  cachePath: string
  onlyIfTintable?: boolean
  onlyIfPrismaticCp15?: boolean
}

const sha256Hex = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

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

export function collectPrismaticJobs(
  stagedEntries: ReadonlyMap<string, VpkPackEntry>,
  stock: VpkIndex,
  equippedParticleRoots: Iterable<string> | undefined,
  colorCacheDir: string
): RecolorJob[] {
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
    ...(equippedParticleRoots ?? [])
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

  return jobs
}
