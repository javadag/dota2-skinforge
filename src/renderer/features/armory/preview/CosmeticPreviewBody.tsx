import { Check, Layers, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { getSetEffectiveRarity, type HeroSet, type HeroSetItem } from '../../../../shared/armory/heroSets'
import {
  displayStyleOptions,
  getStyleNoteByName,
  getStyleOptionsByName,
  type CatalogStyleOption
} from '../../../../shared/armory/itemStyles'
import { getRarityConfig, type ItemDescriptor } from '../../../../shared/armory/rarityConfig'
import Button from '../../../components/ui/Button'
import { generateItemSvg } from '../../../utils/cardSvgGenerator'
import { formatSlotLabel } from '../../../utils/cosmeticPreview'
import { getItemImage } from '../../../utils/itemImages'
import CosmeticPreviewFrame from './CosmeticPreviewFrame'
import type { CosmeticPreviewEntry } from './CosmeticPreviewModal'
import PreviewSetPieces from './PreviewSetPieces'
import { usePreviewViewport } from './usePreviewViewport'

interface CosmeticPreviewBodyProps {
  entry: CosmeticPreviewEntry
  index: number
  total: number
  expanded: boolean
  onToggleExpanded: () => void
  onNavigate: (nextIndex: number) => void
  onClose: () => void
}

function CosmeticPreviewBody({ entry, index, total, expanded, onToggleExpanded, onNavigate, onClose }: CosmeticPreviewBodyProps) {
  const styles: CatalogStyleOption[] = entry.kind === 'item' ? displayStyleOptions(getStyleOptionsByName(entry.item.name)) : []
  const styleNote = entry.kind === 'item' ? getStyleNoteByName(entry.item.name) : undefined
  const initialStyle =
    entry.kind === 'item' && styles.some((s) => s.index === entry.activeStyleIndex)
      ? (entry.activeStyleIndex as number)
      : (styles[0]?.index ?? 0)

  const [selectedStyleIndex, setSelectedStyleIndex] = useState<number>(initialStyle)
  const [inspectedPiece, setInspectedPiece] = useState<HeroSetItem | null>(null)
  const viewport = usePreviewViewport()
  const { resetView } = viewport

  const activeStyle = styles.find((s) => s.index === selectedStyleIndex) ?? styles[0]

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

  return (
    <div className="flex flex-col gap-4">
      <CosmeticPreviewFrame
        viewport={viewport}
        mainSrc={mainSrc}
        mainFallback={mainFallback}
        alt={entry.kind === 'set' ? entry.set.name : (entry.item.name ?? '')}
        rarityName={rarityName}
        rarityColor={rarityColor}
        caption={caption}
        index={index}
        total={total}
        expanded={expanded}
        onToggleExpanded={onToggleExpanded}
        onNavigate={onNavigate}
      />

      {/* Multi-style preview switcher */}
      {entry.kind === 'item' && styles.length >= 2 && (
        <div className="rounded-xl border border-white/10 bg-white/3 p-3">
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
        <PreviewSetPieces
          entry={entry}
          inspectedPiece={inspectedPiece}
          inspectPiece={(piece) => {
            setInspectedPiece(piece)
            resetView()
          }}
        />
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

export default CosmeticPreviewBody
