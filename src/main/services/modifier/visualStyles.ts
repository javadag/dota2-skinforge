import { type SchemaIndex, localize } from './schema'
import { type VdfEntry, isNode, getString, type VdfNode, getNode } from './vdf'
import { assetModifiers } from './assetModifiers'

export interface SchemaStyleOption {
  index: number
  /** Localized display name, when the schema or localization provides one. */
  name: string
  token?: string
  skin?: number
}

export function styleIndexOf(entry: VdfEntry): number | undefined {
  if (!isNode(entry.value)) return undefined
  const raw = getString(entry.value, 'style')
  if (raw === undefined) return undefined
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * Available styles for an item, from `visuals.styles` where present and otherwise from
 * the distinct `style` tags on its `asset_modifier` entries. Names come from the
 * schema's own localization tokens (`#DOTA_Style_...`), which resolve through
 * dota_english.txt.
 */
export function styleOptions(
  schema: SchemaIndex,
  visuals: VdfNode | undefined,
  options?: { excludeHidden?: boolean }
): SchemaStyleOption[] {
  if (!visuals || visuals.opaque) return []
  // Valve marks engine-driven auto-styles (e.g. Rubick Arcana win-counter tiers,
  // Lifestealer Rage, Troll stance) with `hide_styles_from_ui "1"` because they
  // are not user-selectable styles.
  if (options?.excludeHidden && getString(visuals, 'hide_styles_from_ui') === '1') return []
  const byIndex = new Map<number, SchemaStyleOption>()

  const stylesNode = getNode(visuals, 'styles')
  if (stylesNode && !stylesNode.opaque) {
    for (const entry of stylesNode.entries) {
      const index = Number.parseInt(entry.key, 10)
      if (!Number.isFinite(index) || !isNode(entry.value)) continue
      const token = getString(entry.value, 'name')
      const skinRaw = getString(entry.value, 'skin')
      const skin = skinRaw === undefined ? undefined : Number.parseInt(skinRaw, 10)
      byIndex.set(index, {
        index,
        token,
        name: localize(schema, token) ?? `Style ${index + 1}`,
        skin: Number.isFinite(skin) ? skin : undefined
      })
    }
  }

  for (const entry of assetModifiers(visuals)) {
    const index = styleIndexOf(entry)
    if (index === undefined || byIndex.has(index)) continue
    byIndex.set(index, { index, name: `Style ${index + 1}` })
  }

  return [...byIndex.values()].sort((a, b) => a.index - b.index)
}

export function modelForStyle(cosmetic: VdfNode, style: number): string | undefined {
  const styles = getNode(getNode(cosmetic, 'visuals'), 'styles')
  return getString(getNode(styles, String(style)), 'model_player') || getString(cosmetic, 'model_player')
}

/**
 * Numbered alternate-form model keys (`model_player1`, `model_player2`, ...) used by
 * multi-form heroes like Night Stalker (night form) and Tiny (Grow stages 2–4).
 */
export function extraModelPlayers(node: VdfNode | undefined): Array<{ key: string; model: string }> {
  if (!node || node.opaque) return []
  const result: Array<{ key: string; model: string }> = []
  for (const entry of node.entries) {
    if (/^model_player\d+$/i.test(entry.key) && typeof entry.value === 'string' && entry.value) {
      result.push({ key: entry.key.toLowerCase(), model: entry.value })
    }
  }
  return result
}
