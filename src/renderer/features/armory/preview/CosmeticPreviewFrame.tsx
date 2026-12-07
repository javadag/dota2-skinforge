import { ChevronLeft, ChevronRight, Maximize2, Minimize2, ZoomIn, ZoomOut } from 'lucide-react'
import { clampPanOffset, PREVIEW_ZOOM_LEVELS, stepPreviewIndex, stepPreviewZoom } from '../../../utils/cosmeticPreview'

import type { usePreviewViewport } from './usePreviewViewport'

const MIN_ZOOM = PREVIEW_ZOOM_LEVELS[0]
const MAX_ZOOM = PREVIEW_ZOOM_LEVELS[PREVIEW_ZOOM_LEVELS.length - 1]

interface CosmeticPreviewFrameProps {
  viewport: ReturnType<typeof usePreviewViewport>
  mainSrc: string
  mainFallback: string
  alt: string
  rarityName: string
  rarityColor: string
  caption: string | null
  index: number
  total: number
  expanded: boolean
  onToggleExpanded: () => void
  onNavigate: (index: number) => void
}

function CosmeticPreviewFrame({
  viewport,
  mainSrc,
  mainFallback,
  alt,
  rarityName,
  rarityColor,
  caption,
  index,
  total,
  expanded,
  onToggleExpanded,
  onNavigate
}: CosmeticPreviewFrameProps) {
  const { zoom, pan, dragging, frameRef, dragOriginRef, applyZoom, resetView, setDragging, setPan } = viewport
  const canNavigate = total > 1
  return (
    <div className="relative flex flex-col items-center">
      <div
        ref={frameRef}
        className={`relative flex aspect-16/10 w-full items-center justify-center overflow-hidden rounded-xl border-2 bg-[#0a0e18] shadow-inner ${
          zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
        style={{ borderColor: rarityColor }}
        onWheel={(e) => {
          if (e.deltaY === 0) return
          e.preventDefault()
          applyZoom(stepPreviewZoom(zoom, e.deltaY < 0 ? 1 : -1))
        }}
        onPointerDown={(e) => {
          if (zoom <= 1 || e.button !== 0) return
          if ((e.target as HTMLElement).closest('button')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragOriginRef.current = { pointerX: e.clientX, pointerY: e.clientY, panX: pan.x, panY: pan.y }
          setDragging(true)
        }}
        onPointerMove={(e) => {
          const origin = dragOriginRef.current
          const rect = frameRef.current?.getBoundingClientRect()
          if (!origin || !rect) return
          setPan({
            x: clampPanOffset(origin.panX + (e.clientX - origin.pointerX), rect.width, zoom),
            y: clampPanOffset(origin.panY + (e.clientY - origin.pointerY), rect.height, zoom)
          })
        }}
        onPointerUp={() => {
          dragOriginRef.current = null
          setDragging(false)
        }}
        onPointerCancel={() => {
          dragOriginRef.current = null
          setDragging(false)
        }}
      >
        <img
          key={mainSrc}
          src={mainSrc}
          alt={alt}
          draggable={false}
          className="size-full select-none object-contain transition-transform duration-100 ease-out"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transitionProperty: dragging ? 'none' : 'transform'
          }}
          onError={({ currentTarget }) => {
            if (currentTarget.getAttribute('src') === mainFallback) return
            currentTarget.src = mainFallback
          }}
        />
        {canNavigate && (
          <>
            <button
              type="button"
              aria-label="Previous item"
              onClick={() => onNavigate(stepPreviewIndex(index, -1, total))}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/65 text-slate-200 backdrop-blur-xs transition-colors hover:bg-black/85 hover:text-white"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next item"
              onClick={() => onNavigate(stepPreviewIndex(index, 1, total))}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/65 text-slate-200 backdrop-blur-xs transition-colors hover:bg-black/85 hover:text-white"
            >
              <ChevronRight className="size-4" />
            </button>
          </>
        )}
      </div>

      <div className="mt-2.5 flex w-full flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold"
            style={{ borderColor: `${rarityColor}66`, color: rarityColor, backgroundColor: `${rarityColor}1a` }}
          >
            {rarityName}
          </span>
          {caption && (
            <span className="truncate text-[11px] text-slate-300" title={caption}>
              {caption}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/5 p-0.5">
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => applyZoom(stepPreviewZoom(zoom, -1))}
              className="flex size-6 cursor-pointer items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              type="button"
              title={zoom > 1 ? 'Reset zoom' : 'Scroll or click + to zoom'}
              disabled={zoom <= MIN_ZOOM}
              onClick={resetView}
              className="min-w-11 px-1.5 text-center text-[11px] font-medium text-slate-200 tabular-nums transition-colors hover:text-white disabled:cursor-default"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => applyZoom(stepPreviewZoom(zoom, 1))}
              className="flex size-6 cursor-pointer items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>
          <button
            type="button"
            aria-label={expanded ? 'Use normal preview size' : 'Expand preview size'}
            title={expanded ? 'Normal size' : 'Larger frame'}
            onClick={onToggleExpanded}
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
          {canNavigate && (
            <span className="text-[11px] font-medium text-slate-400 tabular-nums">
              {index + 1} / {total}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export default CosmeticPreviewFrame
