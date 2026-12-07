import { useEffect, useState } from 'react'
import { formatCatalogName } from '../../../../shared/armory/armoryCatalog'
import type { CatalogEntry } from '../../../../shared/armory/armory.types'
import type { HeroSet } from '../../../../shared/armory/heroSets'
import type { ItemDescriptor } from '../../../../shared/armory/rarityConfig'
import Modal from '../../../components/ui/Modal'
import { clampPreviewIndex, stepPreviewIndex } from '../../../utils/cosmeticPreview'
import CosmeticPreviewBody from './CosmeticPreviewBody'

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

const CosmeticPreviewModal = ({ entries, currentIndex, onNavigate, onClose }: CosmeticPreviewModalProps) => {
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
      <CosmeticPreviewBody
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

export default CosmeticPreviewModal
