import { armorySlotFor, schemaSlotForArmorySlot } from './armorySlots'
import type { ArmoryJsonItem, ArmoryJsonSlot, HeroArmoryJsonEntry } from './armoryCatalog.types'
import type { ArmoryRarity } from '../../src/shared/armory/armory.types'
import { isArmoryRarity } from '../../src/shared/armory/armoryIdentifiers'
import { type SchemaItem, type SchemaIndex, defaultFor } from '../../src/main/services/modifier/schema'
import { materializeDeep, type VdfNode, getNode, getString } from '../../src/main/services/modifier/vdf'
import { styleOptions } from '../../src/main/services/modifier/visuals'

/** Presentation order for slots that are not already ordered by the previous armory. */
const SLOT_ORDER = [
  'weapon',
  'offhand_weapon',
  'head',
  'body_head',
  'neck',
  'shoulder',
  'armor',
  'arms',
  'gloves',
  'belt',
  'back',
  'legs',
  'tail',
  'misc',
  'mount',
  'summon',
  'shapeshift',
  'hero_base',
  'persona',
  'persona_head',
  'persona_shoulder',
  'persona_armor',
  'persona_arms',
  'persona_gloves',
  'persona_belt',
  'persona_back',
  'persona_legs',
  'persona_weapon',
  'persona_offhand_weapon',
  'persona_misc',
  'persona_mount',
  'persona_tail',
  'ambient_effects',
  'ability1',
  'ability2',
  'ability3',
  'ability4',
  'ability_ultimate',
  'voice'
]

const SLOT_TITLES: Record<string, string> = {
  head: 'Head',
  body_head: 'Head & Body',
  weapon: 'Weapon',
  offhand_weapon: 'Off-Hand Weapon',
  back: 'Back',
  arms: 'Arms',
  shoulder: 'Shoulder',
  belt: 'Belt',
  armor: 'Armor',
  legs: 'Legs',
  neck: 'Neck',
  gloves: 'Gloves',
  tail: 'Tail',
  misc: 'Misc',
  mount: 'Mount',
  summon: 'Summon',
  shapeshift: 'Shapeshift',
  hero_base: 'Base',
  persona: 'Persona',
  ambient_effects: 'Ambient FX',
  voice: 'Voice'
}

function titleFor(slot: string, previous?: ArmoryJsonSlot): string {
  if (previous?.title) return previous.title
  if (SLOT_TITLES[slot]) return SLOT_TITLES[slot]
  return slot
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function rarityOf(item: SchemaItem): ArmoryRarity | undefined {
  const rarity = item.rarity.trim().toLowerCase()
  return isArmoryRarity(rarity) ? rarity : undefined
}

function styleMods(schema: SchemaIndex, text: string, item: SchemaItem): ArmoryJsonItem[] {
  const node = materializeDeep(text, item.entry.value as VdfNode)
  const visuals = getNode(node, 'visuals')
  const styles = styleOptions(schema, visuals, { excludeHidden: true })

  const base: ArmoryJsonItem = { id: Number(item.id), name: item.name }
  const rarity = rarityOf(item)
  if (rarity) base.rarity = rarity
  if (item.image) base.img = item.image

  if (styles.length <= 1) return [base]

  const alternateIcons = visuals ? getNode(visuals, 'alternate_icons') : undefined
  const rows: ArmoryJsonItem[] = []
  const seen = new Set<string>()
  for (const style of styles) {
    const mod: ArmoryJsonItem = { ...base }
    if (style.index > 0) mod.name = `${item.name} - ${style.name}`
    const icon = alternateIcons && !alternateIcons.opaque ? getNode(alternateIcons, String(style.index)) : undefined
    const iconPath = icon ? getString(icon, 'icon_path') : undefined
    if (iconPath) mod.img = iconPath
    // Valve ships some styles that localize to one label and one skin — the three
    // "Vote Only" King of Vipers styles, for instance. The picker cannot tell those
    // apart, so only the first row survives; applying either resolves to the same skin.
    if (seen.has(mod.name)) continue
    seen.add(mod.name)
    rows.push(mod)
  }
  return rows
}

export function buildSlots(schema: SchemaIndex, text: string, owner: string, previous?: HeroArmoryJsonEntry): ArmoryJsonSlot[] {
  const bySlot = new Map<string, Array<{ base: string; style: number; mod: ArmoryJsonItem }>>()

  for (const item of schema.items.values()) {
    if (!item.heroes.includes(owner)) continue
    // Defaults are represented by the UI's synthetic "Official Base" entry, and bundles are
    // containers rather than cosmetics.
    if (item.prefab !== 'wearable') continue
    if (/diretide shimmer costume/i.test(item.name)) continue
    const slot = armorySlotFor(item)
    if (!slot) continue
    if (!item.image) continue

    const mods = styleMods(schema, text, item)
    for (let i = 0; i < mods.length; i++) {
      const list = bySlot.get(slot) ?? []
      list.push({ base: item.name, style: i, mod: mods[i] })
      bySlot.set(slot, list)
    }
  }

  if (!bySlot.size) return []

  // Styles stay adjacent: sort by the base item name first, then by style index.
  for (const list of bySlot.values()) {
    list.sort((a, b) => a.base.localeCompare(b.base, 'en') || a.style - b.style || a.mod.name.localeCompare(b.mod.name, 'en'))
  }

  const previousOrder = new Map((previous?.slots ?? []).map((slot, index) => [slot.slot, index]))
  const previousSlots = new Map((previous?.slots ?? []).map((slot) => [slot.slot, slot]))

  const rank = (slot: string): number => {
    const existing = previousOrder.get(slot)
    if (existing !== undefined) return existing
    const known = SLOT_ORDER.indexOf(slot)
    return 1000 + (known === -1 ? 500 : known)
  }

  return [...bySlot.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en'))
    .map((slot) => {
      const prev = previousSlots.get(slot)
      const out: ArmoryJsonSlot = {
        slot,
        title: titleFor(slot, prev),
        mods: bySlot.get(slot)!.map((entry) => entry.mod)
      }
      // Hero-specific empty state: the default item's own icon for this slot.
      // Use the same bundled `econ/...` icon keys as cosmetic items.
      const fallback = defaultFor(schema, owner, schemaSlotForArmorySlot(slot))?.image
      if (fallback) out.empty_img = fallback
      return out
    })
}
