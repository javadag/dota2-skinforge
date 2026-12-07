import { type VdfNode, getString, setEntry, removeKey } from '../modifier/vdf'

export interface HeroPortraitRemap {
  /** Canonical hero name (e.g. `phantom_assassin`), used to remap `npc_dota_hero_<hero>` in `portraits_card.txt`. */
  hero?: string
  /** Vanilla hero root model path (e.g. `models/heroes/axe/axe.vmdl`). */
  baseModel: string
  /** Vanilla hero model used for background fallback when `baseModel` is a custom alias path not in stock `portraits.txt`. */
  vanillaModel?: string
  /** Cosmetic entity_model path whose camera/lighting block should be copied (e.g. `models/items/axe/ti9_jungle_axe/axe_bare.vmdl`). */
  overrideModel: string
  /**
   * Optional explicit VDF portrait block (e.g. from an overlay's `items_patch.txt` `portrait_game`
   * modifier). When provided, this takes precedence over Valve's stock `portraits.txt` entry.
   */
  overrideBlock?: string
}

export function normalizeModelKey(modelPath: string): string {
  return modelPath.replace(/\\/g, '/').toLowerCase()
}

const PORTRAIT_BG_COLOR_KEYS = [
  'PortraitBackgroundColor1',
  'PortraitBackgroundColor2',
  'PortraitBackgroundColor3',
  'PortraitBackgroundColor4'
] as const

function isNeutralWhiteColor(value: string | undefined): boolean {
  if (!value) return false
  const parts = value.trim().split(/\s+/)
  if (parts.length !== 3) return false
  return parts.every((part) => {
    const n = Number(part)
    return Number.isFinite(n) && Math.abs(n - 1) < 1e-4
  })
}

function hasNeutralWhiteTint(node: VdfNode): boolean {
  return (
    isNeutralWhiteColor(getString(node, 'PortraitBackgroundColor1')) &&
    isNeutralWhiteColor(getString(node, 'PortraitBackgroundColor2')) &&
    isNeutralWhiteColor(getString(node, 'PortraitBackgroundColor3'))
  )
}

function hasNonWhiteStockColors(node: VdfNode): boolean {
  return PORTRAIT_BG_COLOR_KEYS.some((key) => {
    const val = getString(node, key)
    return val !== undefined && !isNeutralWhiteColor(val)
  })
}

export interface PortraitBackgroundOptions {
  /** Official cosmetic portrait block from Valve's `portraits.txt` (e.g. `dk_persona_base.vmdl`). */
  official?: VdfNode
  /** Lowercased VPK paths of staged `.vmat_c` files (e.g. Windrunner Arcana `valveCopies`). */
  stagedBackgrounds?: ReadonlySet<string>
}

function copyBackgroundColors(merged: VdfNode, source: VdfNode): boolean {
  let changed = false
  for (const key of PORTRAIT_BG_COLOR_KEYS) {
    const sourceColor = getString(source, key)
    const currentColor = getString(merged, key)
    if (sourceColor !== undefined) {
      if (currentColor !== sourceColor) {
        setEntry(merged, key, sourceColor)
        changed = true
      }
    } else if (currentColor !== undefined) {
      removeKey(merged, key)
      changed = true
    }
  }
  return changed
}

/**
 * Resolve a remapped or overlay-patched HUD portrait's `PortraitBackgroundTexture` and
 * `PortraitBackgroundColor1..4`:
 *
 * 1. When an overlay stages a replacement at the vanilla hero's `.vmat_c` path (e.g.
 *    Windrunner Arcana overwriting `portraitbackground_windrunner.vmat_c`), keep the vanilla
 *    texture path so Dota loads the staged file.
 * 2. When an overlay patch replaced a painted Persona/Arcana background with the vanilla
 *    hero's tinted texture (e.g. DK Persona using `portraitbackground_gradient_btm.vmat` or
 *    AM Persona using `portraitbackground_glacier.vmat`) while keeping neutral-white (`1 1 1`)
 *    tint values, restore the official cosmetic's painted `PortraitBackgroundTexture` from
 *    Valve's stock `portraits.txt` (or fall back to vanilla tint colors if none exists).
 * 3. Otherwise preserve the cosmetic's own `PortraitBackgroundTexture` and tint colors.
 */
export function resolvePortraitBackground(merged: VdfNode, vanilla: VdfNode, options: PortraitBackgroundOptions = {}): boolean {
  const stockBg = getString(vanilla, 'PortraitBackgroundTexture')
  if (!stockBg) return false

  const stockBgKey = normalizeModelKey(stockBg)
  const compiledStockBg = stockBgKey.endsWith('.vmat') ? `${stockBgKey}_c` : stockBgKey
  const sourceBg = getString(merged, 'PortraitBackgroundTexture')
  const sourceBgKey = sourceBg ? normalizeModelKey(sourceBg) : ''

  if (options.stagedBackgrounds?.has(compiledStockBg)) {
    if (sourceBgKey !== stockBgKey) {
      setEntry(merged, 'PortraitBackgroundTexture', stockBg)
      return true
    }
    return false
  }

  if (sourceBgKey === stockBgKey) {
    const officialBg = options.official ? getString(options.official, 'PortraitBackgroundTexture') : undefined
    if (options.official && officialBg && normalizeModelKey(officialBg) !== stockBgKey) {
      setEntry(merged, 'PortraitBackgroundTexture', officialBg.replace(/\\/g, '/'))
      copyBackgroundColors(merged, options.official)
      return true
    }
    if (hasNeutralWhiteTint(merged) && hasNonWhiteStockColors(vanilla)) {
      return copyBackgroundColors(merged, vanilla)
    }
  }

  return false
}
