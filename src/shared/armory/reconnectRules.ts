import { getCanonicalHero } from './heroAliases'

/**
 * Optional per-slot override for automatic reconnect wearable merging.
 *
 * Empty default slots are detected and merged automatically at Apply time (trying equipped
 * wearable hosts first, then remaining stock wearable slots, then the hero's root body).
 * Entries here are only needed for rare edge cases or optional advisory UI notes.
 */
export interface ReconnectRule {
  /** Hero name or tag (normalized via `getCanonicalHero` for schema matching). */
  hero: string
  /** Empty default wearable slot (e.g. `head`, `tail`). */
  slot: string
  /** Optional item IDs this rule applies to (omit to match every item in the slot). */
  itemIds?: string[]
  /** Skip wearable model merging to preserve guest-only animations/cloth (item may disappear on reconnect). */
  skipMerge?: boolean
  /**
   * Ordered host targets to try before automatic host discovery.
   * Use `'body'` for the hero's root body model, or another wearable slot name (e.g. `'belt'`).
   */
  preferredHosts?: string[]
  /** Keep `particle_create` and `skip_model_combine` on the guest slot instead of moving them to a host wearable. */
  preserveGuestVisuals?: boolean
  /** Optional advisory slot hint shown in the UI (never forces selection). */
  recommendedSlot?: string
}

/** Look up an optional reconnect override for a hero/slot pair, preferring item-specific rules. */
export function findReconnectRule(rules: readonly ReconnectRule[], hero: string, slot: string, itemId?: string): ReconnectRule | undefined {
  const canonical = getCanonicalHero(hero)
  let slotRule: ReconnectRule | undefined
  for (const rule of rules) {
    if (getCanonicalHero(rule.hero) !== canonical || rule.slot !== slot) continue
    if (rule.itemIds?.length) {
      if (itemId && rule.itemIds.includes(itemId)) return rule
    } else if (!slotRule) {
      slotRule = rule
    }
  }
  return slotRule
}
