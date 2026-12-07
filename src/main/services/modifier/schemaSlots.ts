import { type SlotSource } from './schema.types'

const FALLBACK_SLOT = 'weapon'

/**
 * Decide an item's slot. The schema declares `item_slot` for ~9,600 wearables; for the
 * ~1,960 where Valve omitted it we follow the convention the game itself uses: a
 * slot-less wearable is the hero's primary hand item.
 *
 * Measured over all 87 slot-less `default_item`s, every one is the hero's weapon or
 * hand item (Sven's Sword, Wind Ranger's Bow, Legion Commander's Sword, Juggernaut's
 * Weapon, Tidehunter's Anchor, Tinker's Right Arm). The same holds for the slot-less
 * set pieces we need to pair, e.g. "Blades of Voth Domosh - Swords".
 *
 * `item_type_name` was evaluated as a richer signal and deliberately rejected: its
 * vocabulary maps `#DOTA_WearableType_Sword` to `offhand_weapon` more often than to
 * `weapon`, which mis-slotted exactly the case that matters (and moved Windranger's
 * bow out of the weapon slot). The chosen source is recorded on every item so the
 * compiler can report each assumption instead of guessing silently.
 */
export function resolveSlot(item: { prefab: string; slot: string }): { slot: string; source: SlotSource } {
  if (item.slot) return { slot: item.slot, source: 'declared' }
  // A taunt only declares its slot through its prefab, and the weapon convention would mis-slot
  // all 122 of them — which matters because a mis-slotted item would be paired into the wrong
  // default item when it turns up as a set companion.
  if (item.prefab === 'taunt') return { slot: 'taunt', source: 'prefab' }
  if (item.prefab !== 'wearable' && item.prefab !== 'default_item') return { slot: '', source: 'none' }
  return { slot: FALLBACK_SLOT, source: 'fallback' }
}
