/**
 * Dota 2 SkinForge — cosmetic resolution.
 *
 * Turns the user's slot selections into a concrete, explainable list of edits: which
 * default item each cosmetic lands on, why, and what was skipped. Nothing here is
 * hero-specific — persona pieces come from `*_persona_N` default items, and every
 * decision is recorded as a `PatchReason` so the UI can show what the mod will
 * actually do. Only explicitly selected slots are touched; no set auto-fill.
 */

import { getCanonicalHero } from '../../../shared/constants/heroAliases'
import { resolveCosmeticStyle } from '../../../shared/armory/itemStyles'
import { defaultFor, defaultSlots, isPersonaSlot, itemByName, personaVariantSlots, type SchemaIndex, type SchemaItem } from './schema'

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

const DEFAULT_STYLE = 0

/**
 * Global `player_loadout` categories where Valve ships no `baseitem` block in `items_game.txt`.
 * When no default item exists, the selected cosmetic is promoted to `baseitem = 1` in place
 * so the client auto-equips it when the player owns nothing in that loadout slot.
 */
const SELF_BASEITEM_OWNERS = new Set(['ancient', 'tormentor'])

function styleOf(customizations: CustomizationsMap, hero: string, slot: string, rawName?: string): number {
  const style = customizations?.[hero]?.[slot]?.style ?? customizations?.[hero.toLowerCase()]?.[slot]?.style
  return resolveCosmeticStyle(rawName, style)
}

/** The persona a hero's `persona_selector` slot can activate, if the hero has one. */
export function personaItemFor(schema: SchemaIndex, hero: string): SchemaItem | undefined {
  return schema.personaSelectors.get(hero)?.[0]
}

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

interface Claim {
  item: SchemaItem
  style: number
  reason: PatchReason
}

function isExpectedSlotAlias(selectedSlot: string, declaredSlot: string): boolean {
  if (selectedSlot === declaredSlot) return true
  if (selectedSlot === 'persona' && declaredSlot === 'persona_selector') return true
  if (selectedSlot === 'persona_selector' && declaredSlot === 'persona') return true
  const personaSelectedMatch = /^persona_(.+)$/.exec(selectedSlot)
  if (personaSelectedMatch && declaredSlot === `${personaSelectedMatch[1]}_persona_1`) return true
  const personaDeclaredMatch = /^(.+)_persona_\d+$/.exec(declaredSlot)
  if (personaDeclaredMatch && selectedSlot === `persona_${personaDeclaredMatch[1]}`) return true
  return false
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
    const claims = new Map<string, Claim>()

    // 1. Explicit selections.
    for (const [slot, rawName] of Object.entries(selections)) {
      if (typeof rawName !== 'string') continue
      const name = rawName.trim()
      if (!name || /official base/i.test(name) || name.toLowerCase() === 'default') continue

      let item = itemByName(schema, rawName) ?? itemByName(schema, name)
      if (!item) {
        const cleanName = name
          .replace(/\s*-\s*Style\s*\d+/i, '')
          .replace(/\s+Style\s*\d+/i, '')
          .trim()
        if (cleanName !== name) {
          item = itemByName(schema, cleanName)
        }
        if (!item) {
          const dashIndex = name.lastIndexOf(' - ')
          if (dashIndex > 0) {
            const baseName = name.slice(0, dashIndex).trim()
            item = itemByName(schema, baseName)
          }
        }
      }
      if (!item) {
        skipped.push({ hero, slot, itemName: name, reason: 'not found in items_game.txt' })
        continue
      }

      // The item's own declared slot wins when the hero has a default for it. The UI armory
      // and the schema can disagree: after Valve migrated Legion Commander's arcana from her
      // blades to a `hero_base` item, the shipped armory still listed it under `weapon`, so
      // acting on the requested slot wrote the arcana onto the weapon default instead of the
      // base. Slot-less items (music packs, wards, ...) declare nothing, so the requested slot
      // is used for them.
      const declaredSlot = item.slot && defaultFor(schema, hero, item.slot) ? item.slot : undefined
      let targetSlot = declaredSlot ?? slot
      let target = defaultFor(schema, hero, targetSlot)
      if (!target && !declaredSlot && item.resolvedSlot) {
        target = defaultFor(schema, hero, item.resolvedSlot)
        targetSlot = item.resolvedSlot
      }
      if (!target && selfBaseItem) {
        target = item
      }
      if (!target) {
        skipped.push({ hero, slot, itemName: name, reason: `no ${hero} default item for slot "${targetSlot}"` })
        continue
      }
      if (declaredSlot && declaredSlot !== slot) {
        if (!isExpectedSlotAlias(slot, declaredSlot)) {
          warnings.push(`${name}: declared as slot "${declaredSlot}" but selected under "${slot}"; applied to "${declaredSlot}".`)
        }
      }
      claims.set(targetSlot, { item, style: styleOf(customizations, heroTag, slot, rawName), reason: 'requested' })
    }

    // 2. Persona handling.
    const personaRequested = [...claims.keys()].some((slot) => isPersonaSlot(slot))
    const shadowedByPersona = new Map<string, SchemaItem>()
    const selectedPersona = claims.get('persona_selector')?.item ?? personaItemFor(schema, hero)
    if (personaRequested && selectedPersona && personaSlotsOnlyIds.has(selectedPersona.id)) {
      for (const [slot, claim] of claims) {
        if (isPersonaSlot(slot)) continue
        claims.delete(slot)
        skipped.push({ hero, slot, itemName: claim.item.name, reason: 'the active Persona supports only official Persona gear' })
      }
    }
    if (personaRequested) {
      const persona = personaItemFor(schema, hero)
      if (!persona) {
        warnings.push(`${hero}: a persona slot was selected but the schema defines no persona for this hero.`)
      } else {
        // 2a. Activate the persona on its own selector: this carries `type persona`
        //     and the `entity_model` that swaps the hero's body.
        if (!claims.has('persona_selector') && defaultFor(schema, hero, 'persona_selector')) {
          claims.set('persona_selector', { item: persona, style: DEFAULT_STYLE, reason: 'persona-activation' })
        }

        // 2b. Apply each persona piece to the slot it re-skins, so the persona renders
        //     even when the client's own loadout does not switch to `_persona_N` slots.
        //     When a hero has no base default for the slot, the `_persona_N` default item
        //     already carries the piece and there is nothing to substitute.
        const variants = personaVariantSlots(schema, hero)
        for (const [baseSlot, variantItem] of variants) shadowedByPersona.set(baseSlot, variantItem)
        for (const [baseSlot, variantItem] of variants) {
          if (claims.has(baseSlot)) continue
          if (!defaultFor(schema, hero, baseSlot)) {
            // When a hero has no base default for this slot (e.g. Crystal Maiden has no base summon slot),
            // the persona's own `_persona_N` default item already provides it natively without substituting.
            continue
          }
          const pickedPersonaClaim = claims.get(variantItem.resolvedSlot)
          if (pickedPersonaClaim) {
            claims.set(baseSlot, {
              item: pickedPersonaClaim.item,
              style: pickedPersonaClaim.style,
              reason: 'requested'
            })
          } else {
            claims.set(baseSlot, { item: variantItem, style: DEFAULT_STYLE, reason: 'persona-piece' })
          }
        }

        // 2c. Hide base slots the persona does not cover, so adult geometry cannot clip
        //     through the persona body. Only slots that actually render a model are
        //     hidden — default items without `model_player` (voice, pet summons, and the
        //     `hero_base` body slots some heroes have) must never be pointed at the null
        //     prop, which would blank the hero.
        //     When the persona is an overlay asset (e.g. Axe Automaton Persona), the author
        //     replaces files on disk or provides an items patch; pointing base slots at
        //     the null prop replaces valid meshes with a static prop that spawns an ERROR
        //     at the hero's feet on reconnect.
        const activePersona = claims.get('persona_selector')?.item ?? persona
        const isPersonaOverlay = Boolean(activePersona && overlayIds.has(String(activePersona.id)))
        if (!isPersonaOverlay) {
          for (const slot of defaultSlots(schema, hero)) {
            if (isPersonaSlot(slot) || variants.has(slot) || claims.has(slot)) continue
            const target = defaultFor(schema, hero, slot)
            if (!target?.model) continue
            claims.set(slot, { item: target, style: DEFAULT_STYLE, reason: 'persona-hide' })
          }
        }
      }
    }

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
