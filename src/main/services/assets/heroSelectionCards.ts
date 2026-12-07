import { readEntry, type VpkIndex } from '../dota/vpkService'
import { readItemsSection } from '../modifier/itemBlocks'
import { getNode, getString, isNode, parseVdf } from '../modifier/vdf'
import { assetModifiers } from '../modifier/visuals'

export const HERO_SELECTION_CARD_DIR = 'panorama/images/heroes/selection'

export interface HeroSelectionCardCopy {
  /** Valve VPK path of the Arcana/Persona selection card (e.g. `panorama/images/heroes/selection/npc_dota_hero_dragon_knight_persona1_png.vtex_c`). */
  src: string
  /** Vanilla hero selection card path to overwrite (e.g. `panorama/images/heroes/selection/npc_dota_hero_dragon_knight_png.vtex_c`). */
  dst: string
}

/**
 * Scan active patched `items_game.txt` blocks for `icon_replacement_hero` modifiers and
 * map each hero's vanilla Hero Selection grid card to the matching Valve Arcana/Persona
 * selection card texture.
 *
 * The in-match top bar applies `icon_replacement_hero` automatically, but the pre-game
 * Hero Selection grid reads `panorama/images/heroes/selection/<hero>_png.vtex_c` directly.
 */
export function collectHeroSelectionCardCopies(schemaContent: string, targetIds: ReadonlySet<string>): HeroSelectionCardCopy[] {
  if (targetIds.size === 0 || !schemaContent.includes('icon_replacement_hero')) return []

  const blocks = readItemsSection(schemaContent).blocks
  const byAsset = new Map<string, { modifier: string; forced: boolean }>()

  for (const id of targetIds) {
    const span = blocks.get(id)
    if (!span) continue
    const blockText = schemaContent.slice(span.start, span.end)
    if (!blockText.includes('icon_replacement_hero')) continue

    const root = parseVdf(blockText).root
    const visuals = getNode(root, 'visuals')
    if (!visuals || visuals.opaque) continue

    for (const entry of assetModifiers(visuals)) {
      if (!isNode(entry.value) || getString(entry.value, 'type') !== 'icon_replacement_hero') continue
      // Overlay patches for style 0 can carry inactive style 1+ modifiers; active overrides
      // either omit `style` or use `"style" "0"`.
      const style = getString(entry.value, 'style')
      if (style !== undefined && style !== '0') continue

      const asset = getString(entry.value, 'asset')?.trim().toLowerCase()
      const modifier = getString(entry.value, 'modifier')?.trim().toLowerCase()
      if (!asset || !modifier || asset === modifier) continue

      const forced = getString(entry.value, 'force_display') === '1'
      const existing = byAsset.get(asset)
      if (!existing || (forced && !existing.forced)) {
        byAsset.set(asset, { modifier, forced })
      }
    }
  }

  return Array.from(byAsset.entries()).map(([asset, { modifier }]) => ({
    src: `${HERO_SELECTION_CARD_DIR}/${modifier}_png.vtex_c`,
    dst: `${HERO_SELECTION_CARD_DIR}/${asset}_png.vtex_c`
  }))
}

/**
 * Copy official Valve Arcana/Persona selection cards onto the vanilla hero card paths
 * in the staged VPK so the Hero Selection grid matches the in-match top bar.
 */
export function stageHeroSelectionCards(
  schemaContent: string,
  targetIds: ReadonlySet<string>,
  dotaVpkIndex: VpkIndex,
  stageEntry: (rel: string, source: string | Buffer, force?: boolean) => boolean
): number {
  let staged = 0
  for (const { src, dst } of collectHeroSelectionCardCopies(schemaContent, targetIds)) {
    const bytes = readEntry(dotaVpkIndex, src)
    if (!bytes) continue
    if (stageEntry(dst, bytes, false)) staged++
  }
  return staged
}
