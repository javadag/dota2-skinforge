/**
 * Resolves `ability_icon` conflicts between an active base overlay (Arcana/Persona) and an
 * explicitly selected wearable. When a wearable supplies an `ability_icon` for an ability
 * already redirected on a yielding overlay target, the overlay's redirect is updated to match.
 */

import type { AppliedPatch } from '../../modifier/compile'
import type { SchemaIndex, SchemaItem } from '../../modifier/schema'
import { applySplices, escapeToken, find, getNode, getString, isNode, parseVdf, type Splice } from '../../modifier/vdf'
import { assetModifiers } from '../../modifier/visuals'
import { readItemsSection } from '../../modifier/itemBlocks'

/** Arcanas and Personas are hero-wide base overlays whose ability icons yield to equipped wearables. */
export function isBaseHeroOverlay(item: Pick<SchemaItem, 'rarity' | 'resolvedSlot'> | undefined): boolean {
  if (!item) return false
  return item.rarity.toLowerCase() === 'arcana' || item.resolvedSlot === 'persona_selector'
}

export function resolveOverlayAbilityIcons(
  content: string,
  schema: SchemaIndex,
  applied: AppliedPatch[],
  yieldingOverlayTargets: ReadonlySet<string>
): string {
  if (!yieldingOverlayTargets.size) return content

  const picks = applied.filter(
    ({ reason, targetId }) => (reason === 'requested' || reason === 'model-swap') && !yieldingOverlayTargets.has(targetId)
  )
  if (!picks.length) return content

  const { blocks } = readItemsSection(content)
  function redirects(id: string) {
    const span = blocks.get(id)
    if (!span) return []
    const { root } = parseVdf(content.slice(span.start, span.end))
    return assetModifiers(getNode(root, 'visuals')).flatMap(({ value }) => {
      if (!isNode(value) || getString(value, 'type') !== 'ability_icon') return []
      const ability = getString(value, 'asset')?.toLowerCase()
      const modifier = find(value, 'modifier')
      if (!ability || typeof modifier?.value !== 'string' || !modifier.value) return []
      return [{ ability, icon: modifier.value, start: span.start + modifier.valueStart, end: span.start + modifier.valueEnd }]
    })
  }

  const icons = new Map<string, string | null>()
  for (const { hero, targetId } of picks) {
    for (const { ability, icon } of redirects(targetId)) {
      const key = `${hero}/${ability}`
      const previous = icons.get(key)
      // Leave the overlay rule as-is when selected wearables disagree.
      if (previous !== icon) icons.set(key, previous === undefined ? icon : null)
    }
  }

  const splices: Splice[] = []
  for (const id of yieldingOverlayTargets) {
    const heroes = schema.items.get(id)?.heroes
    if (heroes?.length !== 1) continue
    for (const { ability, icon, start, end } of redirects(id)) {
      const selected = icons.get(`${heroes[0]}/${ability}`)
      if (selected && selected !== icon) splices.push({ start, end, text: escapeToken(selected) })
    }
  }
  return applySplices(content, splices)
}
