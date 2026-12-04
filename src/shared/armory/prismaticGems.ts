/**
 * Official Dota 2 Prismatic Gem catalog and pure color helpers.
 *
 * Hex values match Valve's `items_game.txt` `"colors"` (`unusual_*`) entries.
 * Pure TypeScript only — imported by main, renderer, and tests.
 */

export interface PrismaticGem {
  /** Valve `colors` key (e.g. `unusual_terrorblade_abysm`). */
  id: string
  /** In-game display name of the Prismatic Gem. */
  name: string
  /** Canonical `#RRGGBB` uppercase hex color. */
  hex: string
}

export interface PrismaticCapableConfig {
  /** Numeric Valve item ID (e.g. `5957` for Fractal Horns of Inner Abysm). */
  itemId: number
  /** Canonical hero name in Valve's schema. */
  hero: string
  /** Default Prismatic Gem hex color (Valve's stock gem for this item). */
  defaultHex: string
  /** Default Prismatic Gem display name. */
  defaultName: string
}

/** Default gem for Terrorblade's Fractal Horns of Inner Abysm (Reflection's Shade). */
export const TERRORBLADE_DEFAULT_PRISMATIC_HEX = '#FF3C28'

/**
 * All 42 official Dota 2 Prismatic Gems from Valve's `items_game.txt`,
 * ordered with Terrorblade's default first, then alphabetically by display name.
 */
export const OFFICIAL_PRISMATIC_GEMS: readonly PrismaticGem[] = [
  { id: 'unusual_terrorblade_abysm', name: "Reflection's Shade", hex: '#FF3C28' },
  { id: 'unusual_blossom_red', name: 'Blossom Red', hex: '#D76092' },
  { id: 'unusual_blue', name: 'Blue', hex: '#0097CE' },
  { id: 'unusual_bright_green', name: 'Bright Green', hex: '#A1FF59' },
  { id: 'unusual_bright_purple', name: 'Bright Purple', hex: '#8232ED' },
  { id: 'unusual_business_pants', name: 'Brusque Britches Beige', hex: '#F0E68C' },
  { id: 'unusual_international_2012', name: "Champion's Blue", hex: '#507DFE' },
  { id: 'unusual_international_2013', name: "Champion's Green", hex: '#15A515' },
  { id: 'unusual_international_courier_2014', name: "Champion's Purple", hex: '#7F48C3' },
  { id: 'unusual_creators_light', name: "Creator's Light", hex: '#DCF2FF' },
  { id: 'unusual_crystalline_blue', name: 'Crystalline Blue', hex: '#1A3D85' },
  { id: 'unusual_cursed_black', name: 'Cursed Black', hex: '#060606' },
  { id: 'unusual_deep_blue', name: 'Deep Blue', hex: '#3D68C4' },
  { id: 'unusual_deep_green', name: 'Deep Green', hex: '#37864D' },
  { id: 'unusual_defensive_red', name: 'Defensive Red', hex: '#FF4200' },
  { id: 'unusual_diretide_orange', name: 'Diretide Orange', hex: '#F79D00' },
  { id: 'unusual_dredge_earth', name: 'Dredge Earth', hex: '#BDB76B' },
  { id: 'unusual_dungeon_doom', name: 'Dungeon Doom', hex: '#7B68EE' },
  { id: 'unusual_earth_green', name: 'Earth Green', hex: '#5AC355' },
  { id: 'unusual_ember_flame', name: 'Ember Flame', hex: '#FFC604' },
  { id: 'unusual_techies_swine', name: 'Explosive Burst', hex: '#FFAF00' },
  { id: 'unusual_gold', name: 'Gold', hex: '#CFAB31' },
  { id: 'unusual_ice_roshan', name: 'Glacial Flow', hex: '#32ABDC' },
  { id: 'unusual_lava_roshan', name: 'Roshan Lava', hex: '#FF7832' },
  { id: 'unusual_light_green', name: 'Light Green', hex: '#B7CF33' },
  { id: 'unusual_manns_mint', name: "Tnim S'nnam", hex: '#BCDDB3' },
  { id: 'unusual_miasma', name: 'Miasmatic Grey', hex: '#C0C0C0' },
  { id: 'unusual_midas_gold', name: 'Midas Gold', hex: '#FFCA15' },
  { id: 'unusual_orange', name: 'Orange', hex: '#D07733' },
  { id: 'unusual_placid_blue', name: 'Placid Blue', hex: '#94CAD0' },
  { id: 'unusual_plague_grey', name: 'Plague Grey', hex: '#626E5B' },
  { id: 'unusual_plush_shagbark', name: 'Plushy Shag', hex: '#FFC1DC' },
  { id: 'unusual_pristine_platinum', name: 'Pristine Platinum', hex: '#D5E3F5' },
  { id: 'unusual_purple', name: 'Purple', hex: '#8232CF' },
  { id: 'unusual_red', name: 'Red', hex: '#D03D33' },
  { id: 'unusual_rubiline', name: 'Rubiline', hex: '#D11FA1' },
  { id: 'unusual_sea_green', name: 'Sea Green', hex: '#4AB78D' },
  { id: 'unusual_ship', name: 'Ships in the Night', hex: '#191970' },
  { id: 'unusual_summer_warmth', name: 'Summer Warmth', hex: '#FFEEBC' },
  { id: 'unusual_unhallowed_ground', name: 'Unhallowed Ground', hex: '#808000' },
  { id: 'unusual_verdant_green', name: 'Verdant Green', hex: '#51B350' },
  { id: 'unusual_vermilion_renewal', name: 'Vermilion Renewal', hex: '#CA0123' }
]

/** Equipped items that expose the Prismatic Gem / Custom Color Picker UI and build pass. */
export const PRISMATIC_CAPABLE_ITEMS: Readonly<Record<string, PrismaticCapableConfig>> = {
  'Fractal Horns of Inner Abysm': {
    itemId: 5957,
    hero: 'terrorblade',
    defaultHex: TERRORBLADE_DEFAULT_PRISMATIC_HEX,
    defaultName: "Reflection's Shade"
  }
}

export function getPrismaticConfigByName(itemName: string): PrismaticCapableConfig | null {
  return PRISMATIC_CAPABLE_ITEMS[itemName] ?? null
}

export function getPrismaticConfigById(itemId: number): PrismaticCapableConfig | null {
  for (const config of Object.values(PRISMATIC_CAPABLE_ITEMS)) {
    if (config.itemId === itemId) return config
  }
  return null
}

export function supportsPrismaticColor(itemName: string): boolean {
  return getPrismaticConfigByName(itemName) !== null
}

/** Normalize a `#RRGGBB` or `RRGGBB` string into uppercase `#RRGGBB`, or `null` if invalid. */
export function normalizeHexColor(input: string | null | undefined): string | null {
  if (!input) return null
  const trimmed = input.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(trimmed)) return null
  return `#${trimmed.toUpperCase()}`
}

export function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex) ?? TERRORBLADE_DEFAULT_PRISMATIC_HEX
  const r = Number.parseInt(normalized.slice(1, 3), 16)
  const g = Number.parseInt(normalized.slice(3, 5), 16)
  const b = Number.parseInt(normalized.slice(5, 7), 16)
  return [r, g, b]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)))
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0').toUpperCase()
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function findPrismaticGemByHex(hex: string | null | undefined): PrismaticGem | undefined {
  const normalized = normalizeHexColor(hex)
  if (!normalized) return undefined
  return OFFICIAL_PRISMATIC_GEMS.find((gem) => gem.hex === normalized)
}
