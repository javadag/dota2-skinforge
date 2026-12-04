/**
 * Reconnect-safe `.vmdl_c` wearable model merging.
 *
 * Why this exists:
 * When a hero's default item slot has no `model_player` (e.g. Legion Commander legs,
 * Ancient Apparition head/arms, Jakiro heads/tail), the Dota server never spawns a
 * wearable entity for it. Assigning a model in `items_game.txt` renders on first spawn,
 * then vanishes or turns into an ERROR placeholder on match reconnect.
 *
 * How this solves it:
 * Automatically detects every equipped cosmetic whose hero default slot has no stock
 * `model_player` and merges its mesh into a model the client already loads on the fly
 * at Apply time using the bundled `wearable-merger.exe`:
 *   1. Any explicit `preferredHosts` from `data/reconnect-rules.json` (rare overrides),
 *   2. Other equipped wearable slots on the same hero,
 *   3. Remaining stock wearable slots on the same hero,
 *   4. The hero's root body model (`baseModelForHero`) as the universal fallback.
 *
 * If every candidate host fails or the tool is unavailable, we leave the item unmerged
 * and record a warning so the user is notified.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { findReconnectRule, type ReconnectRule } from '../../../../shared/utils/reconnectRules'
import { getAppRoot } from '../../app/appPaths'
import type { CosmeticAssetsManifest } from '../../assets/cosmeticAssets'
import { readEntry, type VpkIndex, type VpkPackEntry } from '../../dota/vpkService'
import type { AppliedPatch } from '../../modifier/compile'
import { baseModelForHero } from '../../modifier/heroBaseModels'
import { defaultFor, defaultSlots, type SchemaIndex } from '../../modifier/schema'
import { detectEol, getNode, getString, isNode, parseVdf, removeKey, serializeValue, setEntry, type VdfNode } from '../../modifier/vdf'
import { assetModifiers, flattenVisuals, mergeAssetModifiers } from '../../modifier/visuals'
import { applyItemBlocks, readItemsSection, retargetAttachedParticlesToParent } from '../itemsGamePatcher'

const runExecFile = promisify(execFile)

type Block = { type: string; bytes: Buffer }
type BindCheckMode = false | true | 'near'
type HostCandidate = { kind: 'slot'; hostSlot: string } | { kind: 'body'; hostModel: string }

const sha256Hex = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

/** Locate the native Windows `wearable-merger.exe` helper (packaged or local build cache). */
function getWearableMerger(): string | undefined {
  if (process.platform !== 'win32' || process.arch !== 'x64') return undefined
  if (process.resourcesPath) {
    const bundled = path.join(process.resourcesPath, 'tools', 'wearable-merger.exe')
    if (fs.existsSync(bundled)) return bundled
  }
  const tool = path.join(getAppRoot(), '.cache', 'wearable-merger', 'wearable-merger.exe')
  return fs.existsSync(tool) ? tool : undefined
}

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

async function retargetParticleOnApply(tool: string, particle: Buffer): Promise<Buffer> {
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

function mergeErrorReason(err: unknown): string {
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

/** Build ordered host candidates for an empty-slot guest: explicit overrides -> equipped slots -> stock slots -> hero body. */
export function buildHostCandidates(
  hero: string,
  guestSlot: string,
  schema: SchemaIndex,
  applied: AppliedPatch[],
  override?: ReconnectRule
): HostCandidate[] {
  const candidates: HostCandidate[] = []
  const seen = new Set<string>()
  const heroBody = baseModelForHero(hero)

  const addSlot = (slot: string) => {
    if (slot === guestSlot || seen.has(`slot:${slot}`)) return
    const def = defaultFor(schema, hero, slot)
    if (!def?.model?.endsWith('.vmdl')) return
    seen.add(`slot:${slot}`)
    candidates.push({ kind: 'slot', hostSlot: slot })
  }
  const addBody = () => {
    if (seen.has('body')) return
    seen.add('body')
    candidates.push({ kind: 'body', hostModel: heroBody })
  }

  for (const preferred of override?.preferredHosts ?? []) {
    if (preferred === 'body') addBody()
    else addSlot(preferred)
  }

  // Prefer slots the user actively customized on this hero (same-set pieces share skeleton/theme).
  for (const patch of applied) {
    if (patch.hero === hero && (patch.reason === 'requested' || patch.reason === 'model-swap')) {
      addSlot(patch.slot)
    }
  }

  // Fall back to any remaining stock wearable slots on the hero in deterministic order.
  for (const slot of defaultSlots(schema, hero).sort()) {
    addSlot(slot)
  }

  // Universal fallback: merge directly into the hero's root body model.
  addBody()
  return candidates
}

/** Check whether `emptySlotRoutes` in the manifest will handle this guest via an existing `additional_wearable`. */
function isHandledByEmptySlotRoute(
  hero: string,
  slot: string,
  manifest: CosmeticAssetsManifest | undefined,
  schema: SchemaIndex,
  content: string,
  spans: ReturnType<typeof readItemsSection>['blocks']
): boolean {
  const route = manifest?.emptySlotRoutes?.[`${hero}/${slot}`]
  if (!route) return false
  const hostDefault = defaultFor(schema, hero, route.hostSlot)
  const hostSpan = hostDefault && spans.get(hostDefault.id)
  if (!hostSpan) return false
  const hostNode = parseVdf(content.slice(hostSpan.start, hostSpan.end)).root
  return assetModifiers(getNode(hostNode, 'visuals')).some(
    (entry) =>
      isNode(entry.value) && getString(entry.value, 'type') === 'additional_wearable' && getString(entry.value, 'asset') === route.model
  )
}

interface MergeOptions {
  content: string
  baseText: string
  rules: readonly ReconnectRule[]
  manifest?: CosmeticAssetsManifest
  schema: SchemaIndex
  applied: AppliedPatch[]
  personaHeroes: ReadonlySet<string>
  entries: Map<string, VpkPackEntry>
  stock: VpkIndex
  warnings?: string[]
}

export async function routeWearableModelMerges(options: MergeOptions): Promise<{ content: string; targets: string[]; models: number }> {
  const { baseText, rules, manifest, schema, applied, personaHeroes, entries, stock, warnings } = options
  let { content } = options
  const targets: string[] = []
  const tool = getWearableMerger()
  const attemptCache = new Map<string, Buffer | string>()
  const bodyMergedParticles: Array<{ hero: string; guestId: string; system: string }> = []
  let spans: ReturnType<typeof readItemsSection>['blocks'] | undefined
  let models = 0

  const readModel = (file: string) => {
    const source = entries.get(file)?.source
    return typeof source === 'string' ? fs.readFileSync(source) : (source ?? readEntry(stock, file))
  }

  // Collect every requested pick whose hero default slot has no stock `model_player`.
  const emptySlotPicks = applied.filter((pick) => {
    if (pick.reason !== 'requested') return false
    if (personaHeroes.has(pick.hero)) return false
    const guestDefault = defaultFor(schema, pick.hero, pick.slot)
    return Boolean(guestDefault && !guestDefault.model)
  })

  for (const pick of emptySlotPicks) {
    const selected = schema.byName.get(pick.itemName)
    if (!selected) continue
    spans ??= readItemsSection(content).blocks
    if (isHandledByEmptySlotRoute(pick.hero, pick.slot, manifest, schema, content, spans)) continue

    const guestSpan = spans.get(pick.targetId)
    if (!guestSpan) continue
    const guest = parseVdf(content.slice(guestSpan.start, guestSpan.end)).root
    const guestModel = getString(guest, 'model_player')
    if (!guestModel?.endsWith('.vmdl')) continue

    const guestPath = `${guestModel.toLowerCase()}_c`
    const guestBytes = readModel(guestPath)
    if (!guestBytes) continue

    const guestVisuals = getNode(guest, 'visuals')
    const guestModifiers = assetModifiers(guestVisuals)
    const selectedItem = parseVdf(baseText.slice(selected.entry.valueStart, selected.entry.valueEnd)).root
    const selectedVisuals = getNode(selectedItem, 'visuals')
    const stockVisuals = selectedVisuals && flattenVisuals(schema, selectedVisuals, pick.style)
    const stockModifiers = assetModifiers(stockVisuals)

    // Entity-model swaps replace the whole hero/unit and are not merged as wearables.
    if ([...stockModifiers, ...guestModifiers].some((entry) => isNode(entry.value) && getString(entry.value, 'type') === 'entity_model')) {
      continue
    }

    const isSkin = (entry: (typeof guestModifiers)[number]) => isNode(entry.value) && getString(entry.value, 'type') === 'model_skin'
    const guestSkins = new Set(guestModifiers.filter(isSkin))
    const guestSkin = getString(guestVisuals, 'skin')
    const hasNonZeroSkin =
      (guestSkin !== undefined && guestSkin !== '0') ||
      [...guestSkins].some(({ value }) => isNode(value) && (getString(value, 'skin') ?? '0') !== '0')

    const override = findReconnectRule(rules, pick.hero, pick.slot)
    const candidates = buildHostCandidates(pick.hero, pick.slot, schema, applied, override)
    if (!candidates.length) continue

    if (!tool) {
      warnings?.push(
        `${pick.hero}/${pick.slot}: "${pick.itemName}" could not be merged for reconnect (wearable-merger.exe not found). It may disappear on reconnect.`
      )
      continue
    }

    const heroBasePick = applied.find((p) => p.hero === pick.hero && p.slot === 'hero_base' && p.reason === 'requested')
    const arcanaMeshGroup = heroBasePick ? `arcana_@${heroBasePick.style + 1}` : undefined

    let mergedSuccess = false
    let lastFailure: { hostLabel: string; reason: string } | undefined

    for (const candidate of candidates) {
      const hostDefault = candidate.kind === 'slot' ? defaultFor(schema, pick.hero, candidate.hostSlot) : undefined
      if (hostDefault && pick.targetId === hostDefault.id) continue
      const hostModel = candidate.kind === 'body' ? candidate.hostModel : hostDefault?.model
      if (!hostModel) continue

      const hostSpan = hostDefault && spans.get(hostDefault.id)
      if (candidate.kind === 'slot' && !hostSpan) continue
      const host = hostSpan ? parseVdf(content.slice(hostSpan.start, hostSpan.end)).root : undefined
      if (host && getString(host, 'model_player') !== hostModel) continue

      const hostPath = `${hostModel.toLowerCase()}_c`
      const hostBytes = readModel(hostPath)
      if (!hostBytes) continue

      // Body merges must also fold any guest `additional_wearable` meshes into the body so they survive reconnect.
      const isAdditional = (entry: (typeof guestModifiers)[number]) =>
        isNode(entry.value) && getString(entry.value, 'type') === 'additional_wearable'
      const guestAdditions = candidate.kind === 'body' ? guestModifiers.filter(isAdditional) : []
      const extraMeshes: Buffer[] = []
      let missingAdditional = false
      for (const addition of guestAdditions) {
        const asset = isNode(addition.value) ? getString(addition.value, 'asset') : undefined
        const bytes = asset?.endsWith('.vmdl') ? readModel(`${asset.toLowerCase()}_c`) : undefined
        if (!bytes) {
          missingAdditional = true
          break
        }
        extraMeshes.push(bytes)
      }
      if (missingAdditional) continue

      const hostLabel = candidate.kind === 'slot' ? candidate.hostSlot : 'hero body'
      const extraKey = extraMeshes.map(sha256Hex).join(',')
      const cacheKey = `${sha256Hex(hostBytes)}:${sha256Hex(guestBytes)}:${extraKey}:${arcanaMeshGroup ?? 'default'}`
      let merged: Buffer | undefined
      const cached = attemptCache.get(cacheKey)

      if (typeof cached === 'string') {
        lastFailure = { hostLabel, reason: cached }
        continue
      }
      if (cached) {
        merged = cached
      } else {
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
          merged = model
          attemptCache.set(cacheKey, model)
        } catch (err) {
          const reason = mergeErrorReason(err)
          attemptCache.set(cacheKey, reason)
          lastFailure = { hostLabel, reason }
          if (reason.includes('Guest model has no embedded meshes')) break
          continue
        }
      }

      const bodygroups = stockModifiers.filter((entry) => isNode(entry.value) && getString(entry.value, 'type') === 'bodygroup_visibility')
      const preserveVisuals = Boolean(override?.preserveGuestVisuals && candidate.kind === 'slot')
      const eol = detectEol(content)
      const changes = new Map<string, string>()

      if (host && hostDefault) {
        // Move `particle_create` and `activity` modifiers onto the real host wearable:
        // empty default slots never spawn a server wearable entity, so activity modifiers
        // (e.g. animations that position an offhand weapon bone) are ignored if left there.
        const movedModifiers = new Set(
          guestModifiers.filter(
            (entry) =>
              isNode(entry.value) &&
              ((!preserveVisuals && getString(entry.value, 'type') === 'particle_create') || getString(entry.value, 'type') === 'activity')
          )
        )
        mergeAssetModifiers(host, [...bodygroups, ...movedModifiers].map((entry) => entry.value).filter(isNode))
        const hostVisuals: VdfNode = getNode(host, 'visuals') ?? { entries: [], start: 0, end: 0 }
        setEntry(host, 'visuals', hostVisuals)
        setEntry(hostVisuals, 'skip_model_combine', '1')
        if (guestVisuals) guestVisuals.entries = guestVisuals.entries.filter((entry) => !movedModifiers.has(entry))
        changes.set(hostDefault.id, serializeValue(host, 2, eol))
      } else {
        if (bodygroups.length) {
          // A body merge has no host item to carry the hide, so keep it on the
          // default item. The merged body supplies the replacement meshes.
          mergeAssetModifiers(guest, bodygroups.map((entry) => entry.value).filter(isNode))
        }
        for (const entry of guestModifiers) {
          if (!isNode(entry.value) || getString(entry.value, 'type') !== 'particle_create') continue
          const system = getString(entry.value, 'modifier')
          if (system) bodyMergedParticles.push({ hero: pick.hero, guestId: pick.targetId, system: system.toLowerCase() })
        }
      }

      removeKey(guest, 'model_player')
      if (guestVisuals) {
        if (!preserveVisuals) removeKey(guestVisuals, 'skip_model_combine')
        if (guestAdditions.length) {
          const mergedAdditions = new Set(guestAdditions)
          guestVisuals.entries = guestVisuals.entries.filter((entry) => !mergedAdditions.has(entry))
        }
        if (!hasNonZeroSkin) {
          guestVisuals.entries = guestVisuals.entries.filter((entry) => !guestSkins.has(entry))
          removeKey(guestVisuals, 'skin')
        }
      }

      changes.set(pick.targetId, serializeValue(guest, 2, eol))
      content = applyItemBlocks(content, changes, { sanitize: false }).text
      spans = undefined
      entries.set(hostPath, { vpkPath: hostPath, source: merged })
      targets.push(...changes.keys())
      models++
      mergedSuccess = true
      break
    }

    if (!mergedSuccess && lastFailure) {
      // A guest `.vmdl_c` with zero embedded meshes (e.g. an attachment/particle-only stub)
      // has no geometry to lose on reconnect, so skip warning.
      if (lastFailure.reason.includes('Guest model has no embedded meshes')) continue
      console.warn(
        `[WearableMerge] On-the-fly merge failed for ${pick.hero}/${pick.slot} (last tried ${lastFailure.hostLabel}):`,
        lastFailure.reason
      )
      warnings?.push(
        `${pick.hero}/${pick.slot}: "${pick.itemName}" could not be merged into ${lastFailure.hostLabel} for reconnect (${lastFailure.reason}). It may disappear on reconnect.`
      )
    }
  }

  if (bodyMergedParticles.length > 0) {
    const retarget = retargetAttachedParticlesToParent(content, new Set(bodyMergedParticles.map((entry) => entry.system)))
    content = retarget.text
    if (retarget.retargeted.size > 0) {
      // Move retargeted `particle_create` modifiers from the model-less guest default item
      // onto the hero's persistent `ambient_effects` default item (e.g. Morphling #507),
      // which always binds `"attach_entity" "parent"` attachments against the hero body.
      const eol = detectEol(content)
      const currentSpans = readItemsSection(content).blocks
      const changes = new Map<string, string>()
      const movedByGuest = new Map<string, { hero: string; systems: Set<string> }>()
      for (const entry of bodyMergedParticles) {
        if (!retarget.retargeted.has(entry.system)) continue
        const bucket = movedByGuest.get(entry.guestId) ?? { hero: entry.hero, systems: new Set<string>() }
        bucket.systems.add(entry.system)
        movedByGuest.set(entry.guestId, bucket)
      }
      for (const [guestId, { hero, systems }] of movedByGuest) {
        const ambientDefault = defaultFor(schema, hero, 'ambient_effects')
        if (!ambientDefault || ambientDefault.id === guestId) continue
        const guestSpan = currentSpans.get(guestId)
        const ambientSpan = currentSpans.get(ambientDefault.id)
        if (!guestSpan || !ambientSpan) continue
        const guestNode = parseVdf(content.slice(guestSpan.start, guestSpan.end)).root
        const guestVis = getNode(guestNode, 'visuals')
        if (!guestVis) continue
        const ambientNode = parseVdf(content.slice(ambientSpan.start, ambientSpan.end)).root
        const toMove = assetModifiers(guestVis).filter(
          (entry) =>
            isNode(entry.value) &&
            getString(entry.value, 'type') === 'particle_create' &&
            systems.has(getString(entry.value, 'modifier')?.toLowerCase() ?? '')
        )
        if (!toMove.length) continue
        mergeAssetModifiers(ambientNode, toMove.map((entry) => entry.value).filter(isNode))
        const movedSet = new Set(toMove)
        guestVis.entries = guestVis.entries.filter((entry) => !movedSet.has(entry))
        changes.set(guestId, serializeValue(guestNode, 2, eol))
        changes.set(ambientDefault.id, serializeValue(ambientNode, 2, eol))
      }
      if (changes.size > 0) {
        content = applyItemBlocks(content, changes, { sanitize: false }).text
        targets.push(...changes.keys())
      }
      if (tool) {
        for (const system of retarget.retargeted) {
          const vpkPath = `${system}_c`
          const particleBytes = readModel(vpkPath)
          if (!particleBytes) continue
          try {
            const patched = await retargetParticleOnApply(tool, particleBytes)
            if (!patched.equals(particleBytes)) {
              entries.set(vpkPath, { vpkPath, source: patched })
            }
          } catch (err) {
            console.warn(`[WearableMerge] Failed to retarget particle ${system}:`, mergeErrorReason(err))
          }
        }
      }
    }
  }

  return { content, targets, models }
}
