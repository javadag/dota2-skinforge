import { getCanonicalHero } from '../constants/heroAliases'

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

/** Look up an optional reconnect override for a hero/slot pair. */
export function findReconnectRule(rules: readonly ReconnectRule[], hero: string, slot: string): ReconnectRule | undefined {
  const canonical = getCanonicalHero(hero)
  return rules.find((rule) => getCanonicalHero(rule.hero) === canonical && rule.slot === slot)
}
