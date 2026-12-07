import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
const runExecFile = promisify(execFile)

type Block = { type: string; bytes: Buffer }
type BindCheckMode = false | true | 'near'
const sha256Hex = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

async function mergeWearableOnApply(
  tool: string,
  host: Buffer,
  guest: Buffer,
  checkWeightedBind: BindCheckMode = false,
  guestMeshGroup?: string
): Promise<Buffer> {
  const dir = await fs.promises.mkdtemp(path.join(tmpdir(), 'skinforge-wearable-'))
  const hostPath = path.join(dir, 'host.vmdl_c')
  const guestPath = path.join(dir, 'guest.vmdl_c')
  const outputPath = path.join(dir, 'merged.vmdl_c')
  try {
    await fs.promises.writeFile(hostPath, host)
    await fs.promises.writeFile(guestPath, guest)
    const args = [hostPath, guestPath, outputPath]
    if (checkWeightedBind) args.push(checkWeightedBind === 'near' ? '--check-near-bind' : '--check-weighted-bind')
    if (guestMeshGroup) args.push('--guest-mesh-group', guestMeshGroup)
    await runExecFile(tool, args, { windowsHide: true, timeout: 20000 })
    return await fs.promises.readFile(outputPath)
  } finally {
    await Promise.allSettled([hostPath, guestPath, outputPath].map((file) => fs.promises.unlink(file)))
    await fs.promises.rmdir(dir).catch(() => {})
  }
}

export async function retargetParticleOnApply(tool: string, particle: Buffer): Promise<Buffer> {
  const dir = await fs.promises.mkdtemp(path.join(tmpdir(), 'skinforge-particle-'))
  const inputPath = path.join(dir, 'in.vpcf_c')
  const outputPath = path.join(dir, 'out.vpcf_c')
  try {
    await fs.promises.writeFile(inputPath, particle)
    await runExecFile(tool, ['--retarget-particle-parent', inputPath, outputPath], { windowsHide: true, timeout: 10000 })
    return await fs.promises.readFile(outputPath)
  } finally {
    await Promise.allSettled([inputPath, outputPath].map((file) => fs.promises.unlink(file)))
    await fs.promises.rmdir(dir).catch(() => {})
  }
}

export function mergeErrorReason(err: unknown): string {
  const stderr = err && typeof err === 'object' && 'stderr' in err ? String((err as { stderr?: unknown }).stderr ?? '').trim() : ''
  return stderr || (err instanceof Error ? err.message : String(err))
}

async function runMerge(
  tool: string,
  hostBytes: Buffer,
  guestBytes: Buffer,
  extraMeshes: Buffer[],
  checkWeightedBind: BindCheckMode,
  guestMeshGroup?: string
): Promise<Buffer> {
  let model = await mergeWearableOnApply(tool, hostBytes, guestBytes, checkWeightedBind, guestMeshGroup)
  for (const extraBytes of extraMeshes) {
    model = await mergeWearableOnApply(tool, model, extraBytes, checkWeightedBind)
  }
  if (!resourceBlocks(model).length) throw new Error('Empty generated model')
  return model
}

/** Parse Valve Resource v12 block directory (16-byte header + 12-byte entries). */
function resourceBlocks(data: Buffer): Block[] {
  if (data.length < 16) throw new Error('Invalid standalone model resource')
  const directory = data.readUInt32LE(8) + 8
  const count = data.readUInt32LE(12)
  if (directory + count * 12 > data.length || data.readUInt32LE(0) !== data.length) {
    throw new Error('Invalid standalone model resource')
  }
  return Array.from({ length: count }, (_, index) => {
    const position = directory + index * 12
    const start = position + 4 + data.readUInt32LE(position + 4)
    const end = start + data.readUInt32LE(position + 8)
    if (start < directory + count * 12 || end > data.length) throw new Error('Invalid model resource block')
    return { type: data.toString('ascii', position, position + 4), bytes: data.subarray(start, end) }
  })
}

export async function mergeWithBindFallback(
  tool: string,
  hostBytes: Buffer,
  guestBytes: Buffer,
  extraMeshes: Buffer[],
  arcanaMeshGroup: string | undefined,
  attemptCache: Map<string, Buffer | string>
): Promise<Buffer | { reason: string; stop: boolean }> {
  const extraKey = extraMeshes.map(sha256Hex).join(',')
  const cacheKey = `${sha256Hex(hostBytes)}:${sha256Hex(guestBytes)}:${extraKey}:${arcanaMeshGroup ?? 'default'}`
  const cached = attemptCache.get(cacheKey)

  if (typeof cached === 'string') return { reason: cached, stop: false }
  if (cached) return cached

  try {
    let bindCheck: BindCheckMode = false
    let model: Buffer
    for (;;) {
      try {
        model = await runMerge(tool, hostBytes, guestBytes, extraMeshes, bindCheck, arcanaMeshGroup)
        break
      } catch (err) {
        const reason = mergeErrorReason(err)
        // Escalate bind-pose checks automatically so unused skeleton bones or tiny
        // Valve export tolerances do not block an otherwise compatible merge.
        if (reason.includes('Different world bind pose')) {
          if (bindCheck === false) {
            bindCheck = true
            continue
          }
          if (bindCheck === true) {
            bindCheck = 'near'
            continue
          }
        }
        throw err
      }
    }

    attemptCache.set(cacheKey, model)
    return model
  } catch (err) {
    const reason = mergeErrorReason(err)
    attemptCache.set(cacheKey, reason)
    return { reason, stop: reason.includes('Guest model has no embedded meshes') }
  }
}
