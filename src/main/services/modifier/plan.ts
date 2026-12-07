/**
 * Dota 2 SkinForge — cosmetic resolution.
 *
 * Turns the user's slot selections into a concrete, explainable list of edits: which
 * default item each cosmetic lands on, why, and what was skipped. Nothing here is
 * hero-specific — persona pieces come from `*_persona_N` default items, and every
 * decision is recorded as a `PatchReason` so the UI can show what the mod will
 * actually do. Only explicitly selected slots are touched; no set auto-fill.
 */

import { getCanonicalHero } from '../../../shared/armory/heroAliases'
import { defaultFor, isPersonaSlot, type SchemaIndex, type SchemaItem } from './schema'
import { resolveExplicitSelections } from './resolveExplicitSelections'
import { planPersonaSelections } from './planPersonaSelections'

export type PatchReason =
  /** The user picked this item for this slot. */
  | 'requested'
  /** The persona selector itself, which swaps the hero's body. */
  | 'persona-activation'
  /** A persona's own piece, applied to the slot it re-skins. */
  | 'persona-piece'
  /** A base slot the active persona does not cover, hidden with the null model. */
  | 'persona-hide'

export interface PlannedPatch {
  hero: string
  slot: string
  defaultItem: SchemaItem
  /** The cosmetic to apply, or null to hide the slot. */
  cosmetic: SchemaItem | null
  style: number
  reason: PatchReason
}

export interface SkippedSelection {
  hero: string
  slot: string
  itemName: string
  reason: string
}

export interface ModificationPlan {
  patches: PlannedPatch[]
  skipped: SkippedSelection[]
  warnings: string[]
}

export type CustomizationsMap = Record<string, Record<string, { style?: number }>>

/**
 * Global `player_loadout` categories where Valve ships no `baseitem` block in `items_game.txt`.
 * When no default item exists, the selected cosmetic is promoted to `baseitem = 1` in place
 * so the client auto-equips it when the player owns nothing in that loadout slot.
 */
const SELF_BASEITEM_OWNERS = new Set(['ancient', 'tormentor'])

/** The persona a hero's `persona_selector` slot can activate, if the hero has one. */
export { personaItemFor } from './planPersonaSelections'

/**
 * Map a UI hero tag to the name the schema uses. The armory and `items_game.txt` use
 * internal names (`windrunner`, `zuus`, `skeleton_king`) while the UI exposes display
 * names (`windranger`, `zeus`, `wraith king`), so aliases are resolved here rather than
 * being duplicated per hero elsewhere.
 */
export function ownerFor(schema: SchemaIndex, heroTag: string): string | undefined {
  const lower = heroTag.toLowerCase()
  const candidates = [
    getCanonicalHero(heroTag),
    lower,
    lower.replace(/\s+/g, '_'),
    lower.replace(/-/g, '_'),
    lower.replace(/[^a-z0-9]/g, '')
  ]
  for (const candidate of candidates) {
    if (candidate && schema.defaults.has(candidate)) return candidate
  }
  return undefined
}

export interface PlanOptions {
  /**
   * Item ids whose model files or schema definitions are supplied by an asset overlay.
   * Overlay personas replace models on disk or in their own patch, so base slots must not
   * be nulled out with prop_null.
   */
  overlayIds?: Iterable<number | string>
  personaSlotsOnlyIds?: Iterable<number | string>
}

/**
 * Build the edits for every hero the user has customised.
 *
 * Order matters: explicit selections are claimed first and never overwritten, then
 * persona pieces and hides, then forced-default conflicts are dropped, then
 * persona-shadowed picks are reported. Anything that cannot be resolved exactly is
 * reported in `skipped`/`warnings` rather than guessed at.
 */
export function buildPlan(
  schema: SchemaIndex,
  equipped: Record<string, Record<string, string>> = {},
  customizations: CustomizationsMap = {},
  options: PlanOptions = {}
): ModificationPlan {
  const patches: PlannedPatch[] = []
  const skipped: SkippedSelection[] = []
  const warnings: string[] = []
  const overlayIds = new Set([...(options.overlayIds ?? [])].map(String))
  const personaSlotsOnlyIds = new Set([...(options.personaSlotsOnlyIds ?? [])].map(String))

  for (const heroTag of Object.keys(equipped)) {
    const selections = equipped[heroTag]
    if (!selections || typeof selections !== 'object') continue

    const resolvedOwner = ownerFor(schema, heroTag)
    const selfBaseItem = !resolvedOwner && SELF_BASEITEM_OWNERS.has(heroTag.toLowerCase())
    const hero = resolvedOwner ?? (selfBaseItem ? heroTag.toLowerCase() : undefined)
    if (!hero) {
      warnings.push(`${heroTag}: no default items found in items_game.txt for this hero.`)
      continue
    }
    const claims = resolveExplicitSelections(schema, hero, heroTag, selections, customizations, selfBaseItem, skipped, warnings)
    const { personaRequested, shadowedByPersona } = planPersonaSelections(
      schema,
      hero,
      claims,
      personaSlotsOnlyIds,
      overlayIds,
      skipped,
      warnings
    )

    // 3. Forced-default slots win over anything else claimed there. Some items
    // declare that a slot must keep its default while they are equipped (Legion
    // Commander's arcana rewrites the default weapon itself). A cosmetic claimed
    // for such a slot renders on first load but fails on reconnect, so drop it
    // loudly — unless it is one of the declared exception items.
    const forced = new Map<string, SchemaItem>()
    for (const claim of claims.values()) {
      for (const slot of claim.item.forcesDefaultSlots) {
        if (!forced.has(slot)) forced.set(slot, claim.item)
      }
    }
    for (const [slot, forcer] of forced) {
      const claim = claims.get(slot)
      if (!claim || claim.item.id === forcer.id) continue
      if (forcer.forcesDefaultExceptions.includes(claim.item.id)) continue
      claims.delete(slot)
      skipped.push({
        hero,
        slot,
        itemName: claim.item.name,
        reason: `${forcer.name} forces the default item in this slot, so "${claim.item.name}" was not applied (they show together on first load but ERROR on reconnect)`
      })
    }

    // 4. Persona bodies render their own variant pieces; an explicit non-persona
    // pick for a covered base slot is ignored by the client, so say so instead of
    // silently shipping an invisible cosmetic. The pick stays applied — removing the
    // persona (or the item) is the user's call.
    if (personaRequested) {
      for (const [slot, variantItem] of shadowedByPersona) {
        const claim = claims.get(slot)
        if (!claim || claim.reason !== 'requested') continue
        if (claim.item.id === variantItem.id) continue
        if (isPersonaSlot(claim.item.resolvedSlot)) continue
        warnings.push(
          `${hero}: "${claim.item.name}" won't show while the persona is active (the persona shows "${variantItem.name}" on this slot instead)`
        )
      }
    }

    for (const [slot, claim] of claims) {
      const target = defaultFor(schema, hero, slot) ?? (selfBaseItem ? claim.item : undefined)
      if (!target) continue
      patches.push({
        hero,
        slot,
        defaultItem: target,
        cosmetic: claim.reason === 'persona-hide' ? null : claim.item,
        style: claim.style,
        reason: claim.reason
      })
    }
  }

  return { patches, skipped, warnings }
}
