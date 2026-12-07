import { Layers } from 'lucide-react'
import type { ArmoryItem, ArmorySlot, CatalogEntry } from '../../../shared/armory/armory.types'
import type { HeroCustomizationsMap } from '../../../shared/armory/customization'
import { findSetForItem, isSetEquipped, recommendedSlotFor, type HeroSet } from '../../../shared/armory/heroSets'
import { styleThumbFor } from '../../../shared/armory/itemStyles'
import { getRarityConfig, type ItemDescriptor } from '../../../shared/armory/rarityConfig'
import { generateItemSvg } from '../../utils/cardSvgGenerator'
import { getItemImage } from '../../utils/itemImages'
import { CosmeticOption, CosmeticThumbnail } from './CosmeticCardPrimitives'
import StyleSelect from './StyleSelect'

interface PickerOptionProps {
  hero: CatalogEntry
  currentSlots: Record<string, string>
  onSelect: () => void
  onPreview: () => void
}

interface PickerSetOptionProps extends PickerOptionProps {
  set: HeroSet
  item: ItemDescriptor
}

export function PickerSetOption({ set, item, hero, currentSlots, onSelect, onPreview }: PickerSetOptionProps) {
  const rarity = getRarityConfig(item)

  return (
    <CosmeticOption
      name={set.name}
      detail={`${rarity.name} · ${set.items.length} pieces`}
      color={rarity.color}
      selected={isSetEquipped(set, currentSlots)}
      thumbnail={
        <CosmeticThumbnail src={getItemImage(item, 'set', hero.tag, hero)} fallback={generateItemSvg(item, 'set')} accent={rarity.color} />
      }
      onSelect={onSelect}
      onPreview={onPreview}
    >
      <details className="mt-2 text-[11px] text-slate-400">
        <summary className="cursor-pointer hover:text-white">Included items</summary>
        <ul className="mt-1 space-y-1">
          {set.items.map((it) => (
            <li key={it.slot + it.name}>{it.name}</li>
          ))}
        </ul>
      </details>
    </CosmeticOption>
  )
}

interface PickerItemOptionProps extends PickerOptionProps {
  item: ArmoryItem
  slot: ArmorySlot
  slots: ArmorySlot[]
  heroCustomizations: HeroCustomizationsMap
  equippedName?: string
  equippedBaseName?: string
  onEquipSet: (set: HeroSet) => void
}

export function PickerItemOption({
  item: it,
  hero,
  slot,
  slots,
  currentSlots,
  heroCustomizations,
  equippedName,
  equippedBaseName,
  onSelect,
  onPreview,
  onEquipSet
}: PickerItemOptionProps) {
  const isHero = !hero.group
  const rarity = getRarityConfig(it)
  const selected = equippedBaseName === it.name
  const styleImg = selected ? styleThumbFor(heroCustomizations, hero.tag, slot.slot, equippedName) : null
  const itemImg = getItemImage(styleImg ? { ...it, img: styleImg } : it, slot.slot, hero.tag, hero)
  const itemSet = isHero ? findSetForItem(hero.tag, it.name) : undefined
  const recommendedSlot = isHero ? recommendedSlotFor(hero.tag, slot.slot) : undefined
  const missingRecommendedTitle =
    recommendedSlot && !currentSlots[recommendedSlot]
      ? (slots.find((s) => s.slot === recommendedSlot)?.title ?? recommendedSlot)
      : undefined
  const recommendedArticle = missingRecommendedTitle && /^[aeiou]/i.test(missingRecommendedTitle) ? 'an' : 'a'

  return (
    <CosmeticOption
      name={it.name}
      detail={rarity.name}
      color={rarity.color}
      selected={selected}
      thumbnail={<CosmeticThumbnail src={itemImg} fallback={generateItemSvg(it, slot.slot)} accent={rarity.color} />}
      onSelect={onSelect}
      onPreview={onPreview}
    >
      {missingRecommendedTitle && (
        <p className="mt-2 text-[11px] text-amber-200">
          For best experience, use with {recommendedArticle} {missingRecommendedTitle} item.
        </p>
      )}
      {itemSet && (
        <button
          type="button"
          className="mt-2 flex cursor-pointer items-center gap-1 rounded bg-purple-500/15 px-2 py-1 text-[10px] font-semibold text-purple-300 hover:bg-purple-500/30 hover:text-white"
          title={`Equip all ${itemSet.items.length} pieces of "${itemSet.name}"`}
          onClick={() => onEquipSet(itemSet)}
        >
          <Layers size={11} />
          Equip Entire Set
        </button>
      )}
      {selected && <StyleSelect hero={hero} slotId={slot.slot} itemName={equippedName || it.name} item={it} />}
    </CosmeticOption>
  )
}
