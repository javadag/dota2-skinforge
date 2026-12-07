import { defaultFor, defaultSlots, isPersonaSlot, personaVariantSlots, type SchemaIndex, type SchemaItem } from './schema'
import type { SkippedSelection } from './plan'
import type { Claim } from './resolveExplicitSelections'

export function personaItemFor(schema: SchemaIndex, hero: string): SchemaItem | undefined {
  return schema.personaSelectors.get(hero)?.[0]
}

const DEFAULT_STYLE = 0

export function planPersonaSelections(
  schema: SchemaIndex,
  hero: string,
  claims: Map<string, Claim>,
  personaSlotsOnlyIds: ReadonlySet<string>,
  overlayIds: ReadonlySet<string>,
  skipped: SkippedSelection[],
  warnings: string[]
) {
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

  return { personaRequested, shadowedByPersona }
}
