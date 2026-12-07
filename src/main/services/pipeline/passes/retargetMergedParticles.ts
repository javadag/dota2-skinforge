import type { VpkPackEntry } from '../../dota/vpkService'
import { applyItemBlocks, readItemsSection } from '../../modifier/itemBlocks'
import { retargetAttachedParticlesToParent } from '../../modifier/retargetAttachedParticles'
import { defaultFor, type SchemaIndex } from '../../modifier/schema'
import { detectEol, getNode, getString, isNode, parseVdf, serializeValue } from '../../modifier/vdf'
import { assetModifiers, mergeAssetModifiers } from '../../modifier/visuals'
import { mergeErrorReason, retargetParticleOnApply } from './runWearableMerger'

export interface BodyMergedParticle {
  hero: string
  guestId: string
  system: string
}

export async function retargetMergedParticles(
  content: string,
  bodyMergedParticles: readonly BodyMergedParticle[],
  schema: SchemaIndex,
  targets: string[],
  tool: string | undefined,
  readModel: (file: string) => Buffer | null | undefined,
  entries: Map<string, VpkPackEntry>
): Promise<string> {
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

  return content
}
