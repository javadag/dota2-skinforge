/**
 * Reconnect-safe `.vmdl_c` wearable model merging.
 *
 * The server creates no wearable entity for a slot whose default lacks `model_player`.
 * A schema-only replacement can render on first spawn and disappear on reconnect.
 * Merge it into a model the client already loads. Host precedence lives in
 * `reconnectHostCandidates.ts`.
 */

import fs from 'node:fs'
import { findReconnectRule, type ReconnectRule } from '../../../../shared/armory/reconnectRules'
import { getWearableMergerPath } from '../../app/appPaths'
import type { CosmeticAssetsManifest } from '../../assets/cosmeticAssets'
import { readEntry, type VpkIndex, type VpkPackEntry } from '../../dota/vpkService'
import type { AppliedPatch } from '../../modifier/compile'
import { defaultFor, type SchemaIndex } from '../../modifier/schema'
import { getNode, getString, isNode, parseVdf } from '../../modifier/vdf'
import { assetModifiers, flattenVisuals } from '../../modifier/visuals'
import { applyItemBlocks, readItemsSection } from '../../modifier/itemBlocks'
import { applyMergedWearable } from './applyMergedWearable'
import { buildHostCandidates, isHandledByEmptySlotRoute } from './reconnectHostCandidates'
import { retargetMergedParticles, type BodyMergedParticle } from './retargetMergedParticles'
import { mergeWithBindFallback } from './runWearableMerger'

export { buildHostCandidates } from './reconnectHostCandidates'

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
  const tool = getWearableMergerPath()
  const attemptCache = new Map<string, Buffer | string>()
  const bodyMergedParticles: BodyMergedParticle[] = []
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

    const override = findReconnectRule(rules, pick.hero, pick.slot, selected.id)
    if (override?.skipMerge) continue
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
      const merged = await mergeWithBindFallback(tool, hostBytes, guestBytes, extraMeshes, arcanaMeshGroup, attemptCache)
      if (!Buffer.isBuffer(merged)) {
        lastFailure = { hostLabel, reason: merged.reason }
        if (merged.stop) break
        continue
      }

      const changes = applyMergedWearable({
        content,
        pick,
        host,
        hostId: hostDefault?.id,
        guest,
        guestVisuals,
        guestModifiers,
        guestAdditions,
        stockModifiers,
        guestSkins,
        hasNonZeroSkin,
        preserveVisuals: Boolean(override?.preserveGuestVisuals && candidate.kind === 'slot'),
        bodyMergedParticles
      })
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

  content = await retargetMergedParticles(content, bodyMergedParticles, schema, targets, tool, readModel, entries)
  return { content, targets, models }
}
