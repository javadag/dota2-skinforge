/**
 * Pure navigation and formatting helpers for the cosmetic quick-inspect lightbox.
 */

/** Step the active preview index by -1 or +1 with wrap-around. Returns -1 when empty. */
export function stepPreviewIndex(current: number, delta: -1 | 1, total: number): number {
  if (total <= 0) return -1
  const normalized = ((current % total) + total) % total
  return (normalized + delta + total) % total
}

/** Keep a preview index within bounds if the backing filtered list shrinks. */
export function clampPreviewIndex(current: number | null, total: number): number | null {
  if (current === null || total <= 0) return null
  return Math.max(0, Math.min(current, total - 1))
}

/** Format a raw Dota slot id (e.g. `persona_head`, `shoulder`) into a readable label. */
export function formatSlotLabel(slotId: string): string {
  return slotId
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export const PREVIEW_ZOOM_LEVELS = [1, 1.25, 1.5, 2, 2.5] as const

/** Step to the next or previous preset zoom level, clamped to the supported range. */
export function stepPreviewZoom(current: number, direction: -1 | 1): number {
  const nearestIdx = PREVIEW_ZOOM_LEVELS.reduce((bestIdx, level, idx) => {
    return Math.abs(level - current) < Math.abs(PREVIEW_ZOOM_LEVELS[bestIdx] - current) ? idx : bestIdx
  }, 0)
  const nextIdx = Math.max(0, Math.min(PREVIEW_ZOOM_LEVELS.length - 1, nearestIdx + direction))
  return PREVIEW_ZOOM_LEVELS[nextIdx]
}

/** Keep a panned image inside its viewport bounds so it cannot be dragged off-screen. */
export function clampPanOffset(offset: number, containerSize: number, zoom: number): number {
  if (zoom <= 1 || containerSize <= 0) return 0
  const maxPan = (containerSize * (zoom - 1)) / 2
  return Math.max(-maxPan, Math.min(maxPan, offset))
}
