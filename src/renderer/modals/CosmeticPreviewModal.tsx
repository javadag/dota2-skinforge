import { Check, ChevronLeft, ChevronRight, Layers, Maximize2, Minimize2, Sparkles, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatCatalogName, type CatalogEntry } from '../../shared/armory/armoryCatalog'
import { getSetEffectiveRarity, type HeroSet, type HeroSetItem } from '../../shared/armory/heroSets'
import { displayStyleOptions, getStyleNoteByName, getStyleOptionsByName, type StyleOption } from '../../shared/armory/itemStyles'
import { getRarityConfig, type ItemDescriptor } from '../../shared/armory/rarityConfig'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { generateItemSvg } from '../utils/cardSvgGenerator'
import {
  clampPanOffset,
  clampPreviewIndex,
  formatSlotLabel,
  PREVIEW_ZOOM_LEVELS,
  stepPreviewIndex,
  stepPreviewZoom
} from '../utils/cosmeticPreview'
import { getItemImage } from '../utils/itemImages'

export type CosmeticPreviewEntry =
  | {
      kind: 'item'
      hero: CatalogEntry
      slotId: string
      slotTitle: string
      item: ItemDescriptor
      selected: boolean
      activeStyleIndex?: number
      itemSet?: HeroSet
      onEquip?: (styleIndex?: number) => void
      onEquipSet?: (set: HeroSet) => void
    }
  | {
      kind: 'set'
      hero: CatalogEntry
      slotTitle: string
      set: HeroSet
      selected: boolean
      onEquip?: () => void
    }

interface CosmeticPreviewModalProps {
  entries: CosmeticPreviewEntry[]
  currentIndex: number | null
  onNavigate: (nextIndex: number) => void
  onClose: () => void
}

function previewEntryKey(entry: CosmeticPreviewEntry): string {
  return entry.kind === 'set' ? `set:${entry.hero.tag}:${entry.set.id}` : `item:${entry.hero.tag}:${entry.slotId}:${entry.item.name ?? ''}`
}

export const CosmeticPreviewModal = ({ entries, currentIndex, onNavigate, onClose }: CosmeticPreviewModalProps) => {
  const [expanded, setExpanded] = useState(false)
  const safeIndex = clampPreviewIndex(currentIndex, entries.length)
  const entry = safeIndex !== null ? entries[safeIndex] : null
  const canNavigate = entries.length > 1 && safeIndex !== null

  useEffect(() => {
    if (!canNavigate) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        onNavigate(stepPreviewIndex(safeIndex, -1, entries.length))
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        onNavigate(stepPreviewIndex(safeIndex, 1, entries.length))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [canNavigate, safeIndex, entries.length, onNavigate])

  if (!entry || safeIndex === null) return null

  const heroTitle = entry.hero.name ?? formatCatalogName(entry.hero.tag)
  const subtitleText = `${heroTitle} · ${entry.slotTitle}`

  return (
    <Modal
      id="cosmeticPreviewModal"
      isOpen
      onClose={onClose}
      maxWidth={expanded ? 'max-w-4xl' : 'max-w-2xl'}
      overlayClassName="z-60"
      title={entry.kind === 'set' ? entry.set.name : (entry.item.name ?? 'Cosmetic')}
      subtitle={<span className="text-[11px] font-semibold text-cyan-400 uppercase tracking-wider">{subtitleText}</span>}
      bodyClassName="p-5"
    >
      <PreviewBody
        key={previewEntryKey(entry)}
        entry={entry}
        index={safeIndex}
        total={entries.length}
        expanded={expanded}
        onToggleExpanded={() => setExpanded((prev) => !prev)}
        onNavigate={onNavigate}
        onClose={onClose}
      />
    </Modal>
  )
}

interface PreviewBodyProps {
  entry: CosmeticPreviewEntry
  index: number
  total: number
  expanded: boolean
  onToggleExpanded: () => void
  onNavigate: (nextIndex: number) => void
  onClose: () => void
}

const MIN_ZOOM = PREVIEW_ZOOM_LEVELS[0]
const MAX_ZOOM = PREVIEW_ZOOM_LEVELS[PREVIEW_ZOOM_LEVELS.length - 1]

function PreviewBody({ entry, index, total, expanded, onToggleExpanded, onNavigate, onClose }: PreviewBodyProps) {
  const styles: StyleOption[] = entry.kind === 'item' ? displayStyleOptions(getStyleOptionsByName(entry.item.name)) : []
  const styleNote = entry.kind === 'item' ? getStyleNoteByName(entry.item.name) : undefined
  const initialStyle =
    entry.kind === 'item' && styles.some((s) => s.index === entry.activeStyleIndex)
      ? (entry.activeStyleIndex as number)
      : (styles[0]?.index ?? 0)

  const [selectedStyleIndex, setSelectedStyleIndex] = useState<number>(initialStyle)
  const [inspectedPiece, setInspectedPiece] = useState<HeroSetItem | null>(null)
  const [zoom, setZoom] = useState<number>(1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const dragOriginRef = useRef<{ pointerX: number; pointerY: number; panX: number; panY: number } | null>(null)

  const activeStyle = styles.find((s) => s.index === selectedStyleIndex) ?? styles[0]

  const applyZoom = (nextZoom: number) => {
    setZoom(nextZoom)
    if (nextZoom <= 1) {
      setPan({ x: 0, y: 0 })
      return
    }
    const rect = frameRef.current?.getBoundingClientRect()
    if (!rect) return
    setPan((prev) => ({
      x: clampPanOffset(prev.x, rect.width, nextZoom),
      y: clampPanOffset(prev.y, rect.height, nextZoom)
    }))
  }

  const resetView = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  // Resolve primary artwork, fallback SVG, and rarity accent for the current view.
  let mainSrc: string
  let mainFallback: string
  let rarityName: string
  let rarityColor: string
  let caption: string | null = null

  if (entry.kind === 'set') {
    if (inspectedPiece) {
      const pieceRarity = getRarityConfig(inspectedPiece)
      mainSrc = getItemImage(inspectedPiece, inspectedPiece.slot, entry.hero.tag, entry.hero)
      mainFallback = generateItemSvg(inspectedPiece, inspectedPiece.slot)
      rarityName = pieceRarity.name
      rarityColor = pieceRarity.color
      caption = `${inspectedPiece.name} (${formatSlotLabel(inspectedPiece.slot)})`
    } else {
      const setItem: ItemDescriptor = { name: entry.set.name, img: entry.set.img, rarity: getSetEffectiveRarity(entry.set) }
      const setRarity = getRarityConfig(setItem)
      mainSrc = getItemImage(setItem, 'set', entry.hero.tag, entry.hero)
      mainFallback = generateItemSvg(setItem, 'set')
      rarityName = `${setRarity.name} · ${entry.set.items.length} pieces`
      rarityColor = setRarity.color
    }
  } else {
    const itemRarity = getRarityConfig(entry.item)
    const displayItem = activeStyle?.img ? { ...entry.item, img: activeStyle.img } : entry.item
    mainSrc = getItemImage(displayItem, entry.slotId, entry.hero.tag, entry.hero)
    mainFallback = generateItemSvg(entry.item, entry.slotId)
    rarityName = itemRarity.name
    rarityColor = itemRarity.color
    if (styles.length >= 2 && activeStyle) {
      caption = `Style: ${activeStyle.name}`
    }
  }

  const canNavigate = total > 1

  return (
    <div className="flex flex-col gap-4">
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
            alt={entry.kind === 'set' ? entry.set.name : (entry.item.name ?? '')}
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

      {/* Multi-style preview switcher */}
      {entry.kind === 'item' && styles.length >= 2 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-purple-300">
            <Sparkles className="size-3.5" />
            <span>Preview Styles ({styles.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {styles.map((style) => {
              const isSelected = style.index === selectedStyleIndex
              return (
                <button
                  key={style.index}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedStyleIndex(style.index)
                    resetView()
                  }}
                  className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? 'border-purple-400/70 bg-purple-500/25 text-white'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {style.name}
                </button>
              )
            })}
          </div>
          {styleNote && <p className="mt-2 text-[11px] leading-snug text-slate-400">{styleNote}</p>}
        </div>
      )}

      {/* Set pieces gallery (clicking a piece inspects its larger image) */}
      {entry.kind === 'set' && entry.set.items.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-300">Included Pieces ({entry.set.items.length})</span>
            {inspectedPiece && (
              <button
                type="button"
                onClick={() => {
                  setInspectedPiece(null)
                  resetView()
                }}
                className="cursor-pointer text-[11px] font-medium text-purple-300 hover:text-purple-200"
              >
                Back to set cover
              </button>
            )}
          </div>
          <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
            {entry.set.items.map((piece) => {
              const pieceKey = `${piece.slot}:${piece.name}`
              const isInspecting = inspectedPiece?.slot === piece.slot && inspectedPiece?.name === piece.name
              const pieceSrc = getItemImage(piece, piece.slot, entry.hero.tag, entry.hero)
              const pieceFallback = generateItemSvg(piece, piece.slot)
              return (
                <button
                  key={pieceKey}
                  type="button"
                  onClick={() => {
                    setInspectedPiece(isInspecting ? null : piece)
                    resetView()
                  }}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border p-1.5 text-left transition-colors ${
                    isInspecting ? 'border-purple-400/60 bg-purple-500/20' : 'border-white/10 bg-black/25 hover:bg-white/10'
                  }`}
                >
                  <img
                    src={pieceSrc}
                    alt=""
                    loading="lazy"
                    className="h-8 w-12 shrink-0 rounded border border-white/10 bg-[#0a0e18] object-contain"
                    onError={({ currentTarget }) => {
                      if (currentTarget.getAttribute('src') === pieceFallback) return
                      currentTarget.src = pieceFallback
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-semibold text-white" title={piece.name}>
                      {piece.name}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">{formatSlotLabel(piece.slot)}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Footer actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
        {entry.kind === 'item' && entry.itemSet && entry.onEquipSet && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              entry.onEquipSet?.(entry.itemSet as HeroSet)
              onClose()
            }}
          >
            <Layers className="size-3.5" />
            Equip Entire Set
          </Button>
        )}
        {entry.onEquip && (
          <Button
            variant={entry.selected && (entry.kind === 'set' || selectedStyleIndex === initialStyle) ? 'secondary' : 'primary'}
            size="sm"
            onClick={() => {
              if (entry.kind === 'item') {
                entry.onEquip?.(styles.length >= 2 ? selectedStyleIndex : undefined)
              } else {
                entry.onEquip?.()
              }
              onClose()
            }}
          >
            {entry.selected && (entry.kind === 'set' || selectedStyleIndex === initialStyle) ? (
              <>
                <Check className="size-3.5" />
                Equipped
              </>
            ) : entry.kind === 'set' ? (
              'Equip Set'
            ) : (
              'Equip'
            )}
          </Button>
        )}
      </div>
    </div>
  )
}
