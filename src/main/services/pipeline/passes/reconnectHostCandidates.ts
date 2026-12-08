import type { ReconnectRule } from '../../../../shared/armory/reconnectRules'
import type { CosmeticAssetsManifest } from '../../assets/cosmeticAssets'
import type { AppliedPatch } from '../../modifier/compile'
import { baseModelForHero } from '../../modifier/heroBaseModels'
import { defaultFor, defaultSlots, isPersonaSlot, type SchemaIndex } from '../../modifier/schema'
import type { readItemsSection } from '../../modifier/itemBlocks'
import { getNode, getString, isNode, parseVdf } from '../../modifier/vdf'
import { assetModifiers } from '../../modifier/visuals'

type HostCandidate = { kind: 'slot'; hostSlot: string } | { kind: 'body'; hostModel: string }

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

  const guestIsPersona = isPersonaSlot(guestSlot)
  const addSlot = (slot: string) => {
    if (slot === guestSlot || seen.has(`slot:${slot}`)) return
    // Persona default slots are not loaded on the base hero (and vice versa), so
    // merging across that boundary makes the guest invisible in-game.
    if (isPersonaSlot(slot) !== guestIsPersona) return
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
export function isHandledByEmptySlotRoute(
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
