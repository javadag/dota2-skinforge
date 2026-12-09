import { baseVariantModelForHero } from '../../modifier/heroBaseModels'
import { getString, isNode, type VdfEntry, type VdfNode } from '../../modifier/vdf'
import { extraModelPlayers } from '../../modifier/visuals'
import { mergeWithBindFallback } from './runWearableMerger'

export type ModelReader = (file: string) => Buffer | null | undefined

export interface GuestVariantModel {
  key: string
  bytes: Buffer
}

/**
 * Load alternate-form `model_playerN` buffers for multi-form guests (e.g. Night Stalker night form).
 */
export function loadGuestVariants(guest: VdfNode, readModel: ModelReader): GuestVariantModel[] {
  return extraModelPlayers(guest)
    .filter((entry) => entry.model.endsWith('.vmdl'))
    .map((entry) => ({ key: entry.key, bytes: readModel(`${entry.model.toLowerCase()}_c`) }))
    .filter((entry): entry is GuestVariantModel => Boolean(entry.bytes))
}

/**
 * Load `additional_wearable` mesh buffers when merging into a hero body so they survive reconnect.
 */
export function loadBodyExtraMeshes(
  guestModifiers: readonly VdfEntry[],
  readModel: ModelReader
): { guestAdditions: VdfEntry[]; extraMeshes: Buffer[] } | null {
  const guestAdditions = guestModifiers.filter((entry) => isNode(entry.value) && getString(entry.value, 'type') === 'additional_wearable')
  const extraMeshes: Buffer[] = []
  for (const addition of guestAdditions) {
    const asset = isNode(addition.value) ? getString(addition.value, 'asset') : undefined
    const bytes = asset?.endsWith('.vmdl') ? readModel(`${asset.toLowerCase()}_c`) : undefined
    if (!bytes) return null
    extraMeshes.push(bytes)
  }
  return { guestAdditions, extraMeshes }
}

export interface MergedVariant {
  hostPath: string
  merged: Buffer
}

export type MergeCandidateResult =
  { ok: true; merged: Buffer; mergedVariants: MergedVariant[] } | { ok: false; reason: string; stop?: boolean }

/**
 * Merge a guest wearable (and any numbered alternate-form `model_playerN` variants, such as
 * Night Stalker's night form) into a single candidate host before committing any edits.
 */
export async function mergeCandidateModels({
  tool,
  hero,
  candidateKind,
  host,
  hostBytes,
  guestBytes,
  guestVariants,
  extraMeshes,
  arcanaMeshGroup,
  attemptCache,
  readModel
}: {
  tool: string
  hero: string
  candidateKind: 'slot' | 'body'
  host?: VdfNode
  hostBytes: Buffer
  guestBytes: Buffer
  guestVariants: readonly GuestVariantModel[]
  extraMeshes: Buffer[]
  arcanaMeshGroup?: string
  attemptCache: Map<string, Buffer | string>
  readModel: ModelReader
}): Promise<MergeCandidateResult> {
  const merged = await mergeWithBindFallback(tool, hostBytes, guestBytes, extraMeshes, arcanaMeshGroup, attemptCache)
  if (!Buffer.isBuffer(merged)) {
    return { ok: false, reason: merged.reason, stop: merged.stop }
  }

  const mergedVariants: MergedVariant[] = []
  for (const variant of guestVariants) {
    const hostVariantModel = candidateKind === 'slot' ? getString(host, variant.key) : baseVariantModelForHero(hero, variant.key)
    if (!hostVariantModel?.endsWith('.vmdl')) {
      return { ok: false, reason: `Host missing ${variant.key} for alternate form` }
    }
    const hostVariantPath = `${hostVariantModel.toLowerCase()}_c`
    const hostVariantBytes = readModel(hostVariantPath)
    if (!hostVariantBytes) {
      return { ok: false, reason: `Host model not found (${hostVariantPath})` }
    }
    const mergedVariant = await mergeWithBindFallback(tool, hostVariantBytes, variant.bytes, extraMeshes, arcanaMeshGroup, attemptCache)
    if (!Buffer.isBuffer(mergedVariant)) {
      return { ok: false, reason: mergedVariant.reason, stop: mergedVariant.stop }
    }
    mergedVariants.push({ hostPath: hostVariantPath, merged: mergedVariant })
  }

  return { ok: true, merged, mergedVariants }
}
