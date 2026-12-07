import { getIconKey } from '../../shared/armory/iconKeys'
import { getSlotSvgIcon } from './slotSvgArtwork'
export { getSlotSvgIcon } from './slotSvgArtwork'

export const CATEGORY_SVG_MAP: Record<string, string> = {
  creeps: '../assets/categories/creeps.svg',
  radiant_creeps: '../assets/categories/creeps.svg',
  dire_creeps: '../assets/categories/creeps.svg',
  courier: '../assets/categories/courier.svg',
  couriers: '../assets/categories/courier.svg',
  wards: '../assets/categories/wards.svg',
  ward: '../assets/categories/wards.svg',
  music: '../assets/categories/music.svg',
  music_packs: '../assets/categories/music.svg',
  official_music_packs: '../assets/categories/music.svg',
  weather: '../assets/categories/weather.svg',
  announcers: '../assets/categories/announcers.svg',
  announcer: '../assets/categories/announcers.svg',
  roshan: '../assets/categories/roshan.svg',
  tower: '../assets/categories/tower.svg',
  towers: '../assets/categories/tower.svg',
  river: '../assets/categories/river.svg',
  cursor: '../assets/categories/cursor.svg',
  huds: '../assets/categories/huds.svg',
  hud: '../assets/categories/huds.svg',
  loadscreens: '../assets/categories/loadscreens.svg',
  loading: '../assets/categories/loadscreens.svg',
  loading_screen: '../assets/categories/loadscreens.svg',
  versus_screen: '../assets/categories/versus_screen.svg',
  versus: '../assets/categories/versus_screen.svg',
  tormentor: '../assets/categories/tormentor.svg',
  ancient: '../assets/categories/ancient.svg',
  kill_streak: '../assets/categories/kill_streak.svg',
  streak_effect: '../assets/categories/kill_streak.svg',
  shader: '../assets/categories/interface.svg',
  emblem: '../assets/categories/emblem.svg',
  interface: '../assets/categories/interface.svg',
  teleport: '../assets/categories/effects.svg',
  blink: '../assets/categories/effects.svg',
  effects: '../assets/categories/effects.svg',
  maps: '../assets/categories/maps.svg',
  terrain: '../assets/categories/terrain.svg',
  world: '../assets/categories/maps.svg',
  default: '../assets/categories/default.svg'
}

export function getCategorySvg(tagOrSlot?: string | null): string | null {
  if (!tagOrSlot) return null
  const key = tagOrSlot.toLowerCase().replace(/\s+/g, '_').replace(/-/g, '_')
  if (CATEGORY_SVG_MAP[key]) return CATEGORY_SVG_MAP[key]
  for (const [k, v] of Object.entries(CATEGORY_SVG_MAP)) {
    if (key.includes(k)) return v
  }
  return null
}

export function getSlotImage(slotId?: string | null): string {
  const cleanSlot = (slotId || 'weapon')
    .toLowerCase()
    .replace(/_persona_\d+$/, '')
    .replace(/\d+$/, '')
  const aliasMap: Record<string, string> = {
    gloves: 'arms',
    neck: 'shoulder',
    body_head: 'head',
    costume: 'armor',
    shapeshift: 'hero_base',
    voice: 'announcer',
    ability1: 'ambient_effects',
    ability2: 'ambient_effects',
    ability3: 'ambient_effects',
    ability4: 'ambient_effects',
    ability_ultimate: 'ambient_effects',
    courier_ground: 'courier',
    courier_flying: 'courier',
    courier_fx: 'courier',
    observer_ward: 'ward',
    sentry_ward: 'ward',
    soundtrack: 'music_pack',
    combat_music: 'music_pack',
    respawn_music: 'music_pack',
    music: 'music_pack'
  }
  const resolved = aliasMap[cleanSlot] || cleanSlot
  // Rendered locally so an empty slot never depends on a remote image.
  const icon = getSlotSvgIcon(resolved, '#8b93a7')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">` +
    `<rect width="80" height="80" rx="10" fill="#151b2b"/>` +
    `<rect x="1" y="1" width="78" height="78" rx="9" fill="none" stroke="rgba(255,255,255,0.08)"/>` +
    `${icon}</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/**
 * Default item textures use the bundled icon pack. Slots without an icon use generic slot art.
 */
export function resolveEmptySlotImage(emptyImg?: string | null, slotId = 'weapon'): string {
  if (typeof emptyImg === 'string' && emptyImg.length > 0) {
    const icon = getIconKey(emptyImg)
    if (icon) return `skinforge-icon://${icon}.webp`
    if (!/^https?:\/\//i.test(emptyImg)) return emptyImg
  }
  return getSlotImage(slotId)
}
