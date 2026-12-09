import type { AppliedPatch } from '../../modifier/compile'
import { detectEol, getNode, getString, isNode, removeKey, serializeValue, setEntry, type VdfEntry, type VdfNode } from '../../modifier/vdf'
import { extraModelPlayers, mergeAssetModifiers } from '../../modifier/visuals'
import type { BodyMergedParticle } from './retargetMergedParticles'

export interface ApplyMergedWearableOptions {
  content: string
  pick: AppliedPatch
  host?: VdfNode
  hostId?: string
  guest: VdfNode
  guestVisuals?: VdfNode
  guestModifiers: VdfEntry[]
  guestAdditions: VdfEntry[]
  stockModifiers: VdfEntry[]
  guestSkins: Set<VdfEntry>
  hasNonZeroSkin: boolean
  preserveVisuals: boolean
  bodyMergedParticles: BodyMergedParticle[]
}

export function applyMergedWearable({
  content,
  pick,
  host,
  hostId,
  guest,
  guestVisuals,
  guestModifiers,
  guestAdditions,
  stockModifiers,
  guestSkins,
  hasNonZeroSkin,
  preserveVisuals,
  bodyMergedParticles
}: ApplyMergedWearableOptions): Map<string, string> {
  const bodygroups = stockModifiers.filter((entry) => isNode(entry.value) && getString(entry.value, 'type') === 'bodygroup_visibility')
  const eol = detectEol(content)
  const changes = new Map<string, string>()

  if (host && hostId) {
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
    changes.set(hostId, serializeValue(host, 2, eol))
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
  for (const { key } of extraModelPlayers(guest)) {
    removeKey(guest, key)
  }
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
  return changes
}
