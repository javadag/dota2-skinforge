import { ITEMS_GAME_VPK_PATH } from '../dota/vpkFormat'
import path from 'node:path'
import { getStyleOptionsByName, resolveCosmeticStyle } from '../../../shared/armory/itemStyles'
import type { HeroAbilityIcons } from '../../../shared/armory/abilityIcons'
import { getOrLoadVpkIndex, readEntry, type VpkIndex } from '../dota/vpkService'
import { buildPlan, buildSchema, ownerFor, personaItemFor, type SchemaIndex, type SchemaItem } from '../modifier'
import { getNode, getString, isNode, materializeDeep, parseVdf, type VdfNode } from '../modifier/vdf'
import { assetModifiers, staticSocketModifiers, styleOptions } from '../modifier/visuals'
import { isBaseHeroOverlay } from '../pipeline/passes/resolveOverlayAbilityIcons'
import { resolveModId } from './armoryService'
import { loadManifest } from './cosmeticAssets'
import { getAbilityIconManifest } from './iconPackService'

export function hasAbilityIconTexture(index: VpkIndex, icon: string): boolean {
  return ['png', 'svg'].some((ext) => index.entries.has(`panorama/images/spellicons/${icon}_${ext}.vtex_c`))
}

export function readAbilityIconModifiers(visuals: VdfNode | undefined, extraModifiers: readonly VdfNode[] = []) {
  const nodes = [...assetModifiers(visuals).map(({ value }) => value), ...extraModifiers]
  return nodes.flatMap((value) => {
    if (!isNode(value) || getString(value, 'type') !== 'ability_icon') return []
    const ability = getString(value, 'asset')?.toLowerCase()
    const icon = getString(value, 'modifier')?.toLowerCase()
    if (!ability || !icon) return []
    // Valve's `minimum_priority "1"` marks fallback icons (e.g. Arcana icons that
    // yield to an equipped Immortal), so it has lower priority than a normal modifier.
    const minimumPriority = Number(getString(value, 'minimum_priority')) > 0
    return [
      {
        ability,
        icon,
        node: value,
        style: getString(value, 'style'),
        priority: minimumPriority ? -1 : 0
      }
    ]
  })
}

/**
 * Map a UI style index to the underlying Valve schema style index.
 * Synthetic styles (e.g. QoP Arcana's Whip styles 2 & 3) do not exist in Valve's
 * `items_game.txt`, so fall back to the schema style sharing their `token` or `skin`.
 */
export function resolveSchemaStyle(schema: SchemaIndex, visuals: VdfNode | undefined, itemName: string, style: number): number {
  const schemaStyles = styleOptions(schema, visuals)
  if (!schemaStyles.length || schemaStyles.some((option) => option.index === style)) return style
  const selected = getStyleOptionsByName(itemName).find((option) => option.index === style)
  if (!selected) return style
  const byToken = selected.token ? schemaStyles.find((option) => option.token === selected.token) : undefined
  if (byToken) return byToken.index
  const bySkin = selected.skin !== undefined ? schemaStyles.find((option) => option.skin === selected.skin) : undefined
  return bySkin ? bySkin.index : style
}

export function getHeroAbilitySlots(index: VpkIndex, hero: string): Array<{ id: string; slot: number }> {
  const internalName = `npc_dota_hero_${hero}`
  const bytes = readEntry(index, `scripts/npc/heroes/${internalName}.txt`)
  if (!bytes) return []
  const { root } = parseVdf(bytes.toString('utf8'))
  const node = getNode(root, internalName) ?? getNode(getNode(root, 'DOTAHeroes'), internalName)
  const seen = new Set<string>()
  return (node?.entries ?? [])
    .flatMap(({ key, value }) => {
      const slot = /^Ability(\d+)$/i.exec(key)
      if (!slot || typeof value !== 'string' || !/^\w+$/.test(value) || /^(?:generic_hidden|special_bonus_)/.test(value) || seen.has(value))
        return []
      seen.add(value)
      return [{ id: value.toLowerCase(), slot: Number(slot[1]) }]
    })
    .sort((a, b) => a.slot - b.slot)
}

const previewSchemas = new WeakMap<VpkIndex, { text: string; schema: ReturnType<typeof buildSchema>; icons: string[] }>()

function getOrBuildPreviewSchema(index: VpkIndex) {
  let current = previewSchemas.get(index)
  if (!current) {
    const text = readEntry(index, ITEMS_GAME_VPK_PATH)?.toString('utf8')
    if (!text) throw new Error('Dota item schema is missing.')
    const localizationText = readEntry(index, 'resource/localization/abilities_english.txt')?.toString('utf8')
    const icons = getAbilityIconManifest()
      .icons.map((key) => (key.startsWith('spellicons/') ? key.slice('spellicons/'.length) : key))
      .filter((icon) => hasAbilityIconTexture(index, icon))
    current = { text, schema: buildSchema(text, { localizationText }), icons }
    previewSchemas.set(index, current)
  }
  return current
}

export function getHeroAbilityIcons(
  dota: string,
  heroTag: string,
  slots: Record<string, string>,
  styles: Record<string, { style?: number }>
): HeroAbilityIcons {
  const index = getOrLoadVpkIndex(path.join(dota, 'dota/pak01_dir.vpk'))
  const { schema, text, icons: available } = getOrBuildPreviewSchema(index)
  const hero = ownerFor(schema, heroTag)
  if (!hero) return { abilities: [], catalog: [], related: [] }
  const hasIcon = new Set(available)
  const related = new Set(available.filter((icon) => icon.startsWith(`${hero}_`) || icon.startsWith(`${hero}/`)))
  const manifest = loadManifest()
  const picks: Record<string, string> = {}
  const customizations: Record<string, { style: number }> = {}
  const displayNames = new Map<string, string>()
  for (const [slot, name] of Object.entries(slots)) {
    const id = resolveModId(heroTag, slot, name)
    const item = id && schema.items.get(String(id))
    if (!item) continue
    picks[slot] = item.name
    displayNames.set(item.id, name)
    customizations[slot] = { style: resolveCosmeticStyle(name, styles[slot]?.style) }
  }

  function modifiers(item: SchemaItem) {
    const node = item.entry.value
    if (!isNode(node)) return []
    materializeDeep(text, node)
    return readAbilityIconModifiers(getNode(node, 'visuals'), staticSocketModifiers(schema, node).modifiers).filter(({ icon }) =>
      hasIcon.has(icon)
    )
  }

  const plan = buildPlan(
    schema,
    { [heroTag]: picks },
    { [heroTag]: customizations },
    {
      personaSlotsOnlyIds: manifest.personaSlotsOnlyIds
    }
  )
  const equipped = new Map<string, { icon: string; priority: number; source: string }>()
  for (const { cosmetic, style } of plan.patches) {
    if (!cosmetic) continue
    const node = cosmetic.entry.value
    if (!isNode(node)) continue
    materializeDeep(text, node)
    const visuals = getNode(node, 'visuals')
    const source = displayNames.get(cosmetic.id) ?? cosmetic.name
    const schemaStyle = resolveSchemaStyle(schema, visuals, source, style)
    const staticModifiers = staticSocketModifiers(schema, node).modifiers
    for (const change of readAbilityIconModifiers(visuals, staticModifiers).filter(({ icon }) => hasIcon.has(icon))) {
      if (change.style !== undefined && Number(change.style) !== schemaStyle) continue
      // Match `resolveOverlayAbilityIcons`: explicitly equipped wearables (e.g. Immortals)
      // outrank Arcana/Persona base overlays, while `minimum_priority "1"` stays lowest.
      const priority = change.priority < 0 ? change.priority : isBaseHeroOverlay(cosmetic) ? 0 : 1
      const current = equipped.get(change.ability)
      if (!current || priority > current.priority) {
        equipped.set(change.ability, {
          icon: change.icon,
          priority,
          source
        })
      }
      related.add(change.icon)
    }
  }

  const abilities = getHeroAbilitySlots(index, hero).flatMap(({ id, slot }) => {
    if (!hasIcon.has(id) && !equipped.has(id)) return []
    const change = equipped.get(id)
    const token = `DOTA_Tooltip_ability_${id}`
    const fallback = id
      .replace(new RegExp(`^${hero}_`), '')
      .replaceAll('_', ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
    return [
      {
        id,
        slot,
        defaultIcon: id,
        equippedIcon: change?.icon ?? id,
        name: schema.localization.get(token) ?? schema.localization.get(token.toLowerCase()) ?? fallback,
        source: change?.source
      }
    ]
  })
  // Persona selectors can supply icons whose names are unrelated to the hero's internal name.
  const persona = personaItemFor(schema, hero)
  if (persona) for (const { icon } of modifiers(persona)) related.add(icon)
  for (const { defaultIcon } of abilities) if (hasIcon.has(defaultIcon)) related.add(defaultIcon)
  return { abilities, catalog: available, related: [...related] }
}
