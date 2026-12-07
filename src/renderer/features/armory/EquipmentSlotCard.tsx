import { X } from 'lucide-react'
import { useState } from 'react'
import { resolveArmoryEntry } from '../../../shared/armory/armoryCatalog'
import type { ArmorySlot, CatalogEntry } from '../../../shared/armory/armory.types'
import { getSetEffectiveRarity, recommendedSlotFor, type HeroSet } from '../../../shared/armory/heroSets'
import { getStyleOptionsByName, inferStyleIndex, styleThumbFor } from '../../../shared/armory/itemStyles'
import { getRarityConfig } from '../../../shared/armory/rarityConfig'
import CosmeticPreviewModal, { type CosmeticPreviewEntry } from './preview/CosmeticPreviewModal'
import { useAppStore } from '../../state/useAppStore'
import { generateItemSvg } from '../../utils/cardSvgGenerator'
import { getItemImage } from '../../utils/itemImages'
import { getSlotImage, resolveEmptySlotImage } from '../../utils/slotSvgIcons'
import { CosmeticThumbnail, PreviewZoomButton, cosmeticCardClass } from './CosmeticCardPrimitives'
import PrismaticColorSelect from './PrismaticColorSelect'
import StyleSelect from './StyleSelect'

interface EquipmentSlotCardProps {
  hero: CatalogEntry
  slot: ArmorySlot
  equippedName?: string
  equippedSet?: HeroSet
  portrait: string
}

function EquipmentSlotCard({ hero, slot, equippedName, equippedSet, portrait }: EquipmentSlotCardProps) {
  const openSlotModal = useAppStore((s) => s.openSlotModal)
  const resetHeroSlot = useAppStore((s) => s.resetHeroSlot)
  const resetAllHeroSlots = useAppStore((s) => s.resetAllHeroSlots)
  const setSlotCustomization = useAppStore((s) => s.setSlotCustomization)
  const customizations = useAppStore((s) => s.heroCustomizations)
  const equippedSlots = useAppStore((s) => s.heroSlots[hero.tag])
  const [previewOpen, setPreviewOpen] = useState(false)
  const completeSet = slot.slot === 'complete_set'
  const slotId = completeSet ? 'set' : slot.slot
  const item = equippedSet
    ? { name: equippedSet.name, rarity: getSetEffectiveRarity(equippedSet), img: equippedSet.img }
    : equippedName
      ? (slot.mods.find((mod) => mod.name === equippedName) ?? { name: equippedName, rarity: 'rare' })
      : null
  const styleImg = !completeSet && item ? styleThumbFor(customizations, hero.tag, slot.slot, equippedName) : null
  const rarity = getRarityConfig(item)
  const name = item?.name ?? 'Official Base Model'
  const recommendedSlot = item && !completeSet ? recommendedSlotFor(hero.tag, slot.slot) : undefined
  const recommendedTitle =
    recommendedSlot && !equippedSlots?.[recommendedSlot]
      ? (resolveArmoryEntry(hero.tag, hero)?.slots.find((s) => s.slot === recommendedSlot)?.title ?? recommendedSlot)
      : undefined
  const recommendedArticle = recommendedTitle && /^[aeiou]/i.test(recommendedTitle) ? 'an' : 'a'
  const recommendedNote = recommendedTitle ? `For best experience, use with ${recommendedArticle} ${recommendedTitle} item.` : undefined
  const thumbnail = item
    ? getItemImage(styleImg ? { ...item, img: styleImg } : item, slotId, hero.tag, hero)
    : completeSet
      ? portrait
      : resolveEmptySlotImage(slot.empty_img, slotId)

  const savedStyle = !completeSet ? customizations[hero.tag]?.[slot.slot]?.style : undefined
  const activeStyleIndex = typeof savedStyle === 'number' ? savedStyle : inferStyleIndex(equippedName, getStyleOptionsByName(equippedName))

  const previewEntry: CosmeticPreviewEntry | null = equippedSet
    ? {
        kind: 'set',
        hero,
        slotTitle: slot.title,
        set: equippedSet,
        selected: true
      }
    : item
      ? {
          kind: 'item',
          hero,
          slotId: slot.slot,
          slotTitle: slot.title,
          item,
          selected: true,
          activeStyleIndex,
          onEquip: (styleIndex?: number) => {
            if (styleIndex !== undefined) {
              setSlotCustomization(hero.tag, slot.slot, { style: styleIndex })
            }
          }
        }
      : null

  return (
    <article
      className={`${cosmeticCardClass} group h-full relative p-2 ${item ? 'border-purple-500/45' : 'border-white/10'}`}
      data-slot-id={slot.slot}
    >
      <button
        type="button"
        className="block w-full min-w-0 cursor-pointer rounded-md text-left focus-visible:outline-2 focus-visible:outline-purple-400"
        onClick={() => openSlotModal(hero, slot)}
        aria-label={`Choose ${slot.title}: ${name}`}
      >
        <div className={`slot-name mb-2 flex min-h-6 items-center text-xs font-semibold text-white ${item ? 'pr-6' : ''}`}>
          <span className="truncate" title={slot.title}>
            {slot.title}
          </span>
        </div>
        <CosmeticThumbnail
          src={thumbnail}
          fallback={item ? generateItemSvg(item, slotId) : getSlotImage(slotId)}
          fit="cover"
          muted={!item}
          zoom={completeSet && !item}
          accent={item ? rarity.color : undefined}
        />
        <div className="mt-2 truncate text-xs font-semibold text-white" title={name}>
          {name}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-slate-400" style={{ color: item ? rarity.color : undefined }}>
          {equippedSet ? `${rarity.name} · ${equippedSet.items.length} pieces` : rarity.name}
        </div>
        {recommendedNote && (
          <p className="mt-1 text-[11px] leading-tight text-amber-200" title={recommendedNote}>
            {recommendedNote}
          </p>
        )}
      </button>
      {item && (
        <button
          type="button"
          className="absolute right-2 top-2 cursor-pointer rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          aria-label={completeSet ? 'Reset loadout to default' : `Reset ${slot.title} to default`}
          data-reset-slot={slot.slot}
          onClick={() => (completeSet ? resetAllHeroSlots(hero.tag) : resetHeroSlot(hero.tag, slot.slot))}
        >
          <X size={14} />
        </button>
      )}
      {previewEntry && <PreviewZoomButton label={`Inspect ${name}`} className="right-3.5 top-11.5" onClick={() => setPreviewOpen(true)} />}
      {item && !completeSet && equippedName && <StyleSelect hero={hero} slotId={slot.slot} itemName={equippedName} item={item} />}
      {item && !completeSet && equippedName && <PrismaticColorSelect hero={hero} slotId={slot.slot} itemName={equippedName} />}
      {previewEntry && previewOpen && (
        <CosmeticPreviewModal entries={[previewEntry]} currentIndex={0} onNavigate={() => {}} onClose={() => setPreviewOpen(false)} />
      )}
    </article>
  )
}

export default EquipmentSlotCard
