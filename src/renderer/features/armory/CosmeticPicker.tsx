import { useState } from 'react'
import type { ArmorySlot, CatalogEntry } from '../../../shared/armory/armory.types'
import { formatCatalogName } from '../../../shared/armory/armoryCatalog'
import { findSetForItem, getHeroSets, getSetEffectiveRarity, isSetEquipped, type HeroSet } from '../../../shared/armory/heroSets'
import { getStyleOptionsByName, inferStyleIndex, styleVariantBaseName } from '../../../shared/armory/itemStyles'
import { getItemRarityKey, getRarityConfig, PICKER_RARITY_ORDER, type ItemDescriptor } from '../../../shared/armory/rarityConfig'
import { SPECIAL_SLOTS } from '../../../shared/constants/dotaConstants'
import { useAppStore } from '../../state/useAppStore'
import { resolveCatalogThumbnail } from '../../utils/itemImages'
import { cosmeticGridClass, CosmeticOption, CosmeticThumbnail } from './CosmeticCardPrimitives'
import CosmeticPreviewModal, { type CosmeticPreviewEntry } from './preview/CosmeticPreviewModal'
import { isPersonaSlotId } from './state/loadoutSlots'

import CosmeticPickerFilters from './CosmeticPickerFilters'
import { PickerItemOption, PickerSetOption } from './CosmeticPickerOptions'

interface CosmeticPickerProps {
  hero: CatalogEntry
  slot: ArmorySlot
  slots: ArmorySlot[]
  inline?: boolean
  onEquipped?: () => void
}

function pickerRarity(item: ItemDescriptor) {
  const rarity = getItemRarityKey(item)
  return rarity === 'uncommon' ? 'common' : rarity
}

const CosmeticPicker = ({ hero, slot, slots, inline, onEquipped }: CosmeticPickerProps) => {
  const modalRarityFilter = useAppStore((s) => s.modalRarityFilter)
  const modalSearchQuery = useAppStore((s) => s.modalSearchQuery)
  const heroSlots = useAppStore((s) => s.heroSlots)
  const heroActiveStance = useAppStore((s) => s.heroActiveStance)
  const setHeroSlot = useAppStore((s) => s.setHeroSlot)
  const setSlotCustomization = useAppStore((s) => s.setSlotCustomization)
  const heroCustomizations = useAppStore((s) => s.heroCustomizations)
  const equipSet = useAppStore((s) => s.equipSet)
  const resetHeroSlot = useAppStore((s) => s.resetHeroSlot)
  const resetAllHeroSlots = useAppStore((s) => s.resetAllHeroSlots)
  const addLog = useAppStore((s) => s.addLog)
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)

  const isCompleteSet = slot.slot === SPECIAL_SLOTS.COMPLETE_SET
  const isHero = !hero.group
  const query = modalSearchQuery.toLowerCase().trim()
  const currentSlots = heroSlots[hero.tag] || {}
  const showPersona = heroActiveStance[hero.tag] === 'persona' && slots.some((s) => isPersonaSlotId(s.slot) && s.mods.length > 0)
  const sets = isCompleteSet ? getHeroSets(hero.tag).filter((s) => (showPersona ? s.isPersona : !s.isPersona)) : []
  const equippedSet = sets.find((s) => isSetEquipped(s, currentSlots))
  const equippedName = currentSlots[slot.slot]
  const equippedBaseName = equippedName ? (styleVariantBaseName(equippedName) ?? equippedName) : undefined

  // Hide style variants only when their base card provides access to them.
  const items = isCompleteSet ? [] : slot.mods
  const rowNames = new Set(items.map((it) => it.name))
  const visibleItems = items.filter((it) => {
    const base = styleVariantBaseName(it.name)
    return !base || !rowNames.has(base)
  })
  const setOptions = sets.map((set) => ({ set, item: { name: set.name, img: set.img, rarity: getSetEffectiveRarity(set) } }))
  const available = new Set([...visibleItems, ...setOptions.map(({ item }) => item)].map(pickerRarity))
  const tabs = PICKER_RARITY_ORDER.filter((rarity) => available.has(rarity) && (isHero || (rarity !== 'arcana' && rarity !== 'persona')))
  const activeFilter = tabs.find((rarity) => rarity === modalRarityFilter) ?? 'all'

  const matchesFilter = (item: ItemDescriptor, extra: (string | undefined)[]) =>
    (activeFilter === 'all' || pickerRarity(item) === activeFilter) &&
    (!query || [item.name, item.rarity, getRarityConfig(item).name, ...extra].some((value) => value?.toLowerCase().includes(query)))

  const filteredItems = visibleItems.filter((it) =>
    matchesFilter(
      it,
      getStyleOptionsByName(it.name).map((style) => style.name)
    )
  )
  const filteredSets = setOptions.filter(({ set, item }) => matchesFilter(item, [set.rarity, ...set.items.map((it) => it.name)]))
  const defaultName = isHero ? 'Official Base Model' : 'Default'
  const showDefault = activeFilter === 'all' && (!query || defaultName.toLowerCase().includes(query) || 'default'.includes(query))
  const defaultIcon = '../assets/categories/default.svg'
  const baseThumb = resolveCatalogThumbnail(hero)

  const equipItemWithStyle = (itemName: string, explicitStyle?: number) => {
    const impliedStyle =
      explicitStyle !== undefined
        ? explicitStyle
        : equippedName && styleVariantBaseName(equippedName) === itemName
          ? inferStyleIndex(equippedName, getStyleOptionsByName(itemName))
          : 0
    setHeroSlot(hero.tag, slot.slot, itemName)
    if (explicitStyle !== undefined || impliedStyle) {
      setSlotCustomization(hero.tag, slot.slot, { style: impliedStyle })
    }
    onEquipped?.()
    addLog(`Equipped ${itemName} on ${formatCatalogName(hero.tag)} [${slot.title}].`, 'success')
  }

  const equipCompleteSet = (set: HeroSet) => {
    equipSet(hero.tag, set)
    onEquipped?.()
  }

  const previewEntries: CosmeticPreviewEntry[] = isCompleteSet
    ? filteredSets.map(({ set }) => ({
        kind: 'set' as const,
        hero,
        slotTitle: slot.title,
        set,
        selected: isSetEquipped(set, currentSlots),
        onEquip: () => equipCompleteSet(set)
      }))
    : filteredItems.map((it) => {
        const selected = equippedBaseName === it.name
        const savedStyle = selected ? heroCustomizations[hero.tag]?.[slot.slot]?.style : undefined
        const activeStyleIndex =
          typeof savedStyle === 'number' ? savedStyle : selected ? inferStyleIndex(equippedName, getStyleOptionsByName(it.name)) : 0
        const itemSet = isHero ? findSetForItem(hero.tag, it.name) : undefined
        return {
          kind: 'item' as const,
          hero,
          slotId: slot.slot,
          slotTitle: slot.title,
          item: it,
          selected,
          activeStyleIndex,
          itemSet,
          onEquip: (styleIndex?: number) => equipItemWithStyle(it.name, styleIndex),
          onEquipSet: itemSet ? equipCompleteSet : undefined
        }
      })

  return (
    <div className={`flex min-h-0 min-w-0 flex-col gap-3 ${inline ? '' : 'p-3'}`}>
      <CosmeticPickerFilters isCompleteSet={isCompleteSet} tabs={tabs} activeFilter={activeFilter} />

      <div id="slotModalList" className={`${cosmeticGridClass} ${inline ? '' : 'min-h-0 overflow-y-auto pr-1'}`}>
        {showDefault && (
          <CosmeticOption
            name={defaultName}
            detail={isHero ? 'Default' : 'Valve Official Base'}
            selected={isCompleteSet ? !equippedSet : !equippedName}
            thumbnail={<CosmeticThumbnail src={baseThumb} fallback={defaultIcon} fit={isCompleteSet ? 'cover' : 'contain'} />}
            onSelect={() => {
              if (isCompleteSet) {
                resetAllHeroSlots(hero.tag)
              } else {
                resetHeroSlot(hero.tag, slot.slot)
                addLog(`Reset ${formatCatalogName(hero.tag)} [${slot.title}] to Official Base.`, 'info')
              }
              onEquipped?.()
            }}
          />
        )}

        {filteredSets.map(({ set, item }, index) => (
          <PickerSetOption
            key={set.id}
            set={set}
            item={item}
            hero={hero}
            currentSlots={currentSlots}
            onSelect={() => equipCompleteSet(set)}
            onPreview={() => setPreviewIndex(index)}
          />
        ))}
        {filteredItems.map((item, index) => (
          <PickerItemOption
            key={item.name}
            item={item}
            hero={hero}
            slot={slot}
            slots={slots}
            currentSlots={currentSlots}
            equippedName={equippedName}
            equippedBaseName={equippedBaseName}
            heroCustomizations={heroCustomizations}
            onSelect={() => equipItemWithStyle(item.name)}
            onPreview={() => setPreviewIndex(index)}
            onEquipSet={equipCompleteSet}
          />
        ))}

        {!showDefault && !filteredSets.length && !filteredItems.length && (
          <p className="col-span-full py-8 text-center text-xs text-slate-400">No cosmetics match your filters.</p>
        )}
      </div>

      <CosmeticPreviewModal
        entries={previewEntries}
        currentIndex={previewIndex}
        onNavigate={setPreviewIndex}
        onClose={() => setPreviewIndex(null)}
      />
    </div>
  )
}

export default CosmeticPicker
