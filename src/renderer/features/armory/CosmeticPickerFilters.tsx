import { Search } from 'lucide-react'
import { RARITY_CONFIG, type ItemRarity } from '../../../shared/armory/rarityConfig'
import { useAppStore } from '../../state/useAppStore'

interface CosmeticPickerFiltersProps {
  isCompleteSet: boolean
  tabs: ItemRarity[]
  activeFilter: ItemRarity | 'all'
}

function CosmeticPickerFilters({ isCompleteSet, tabs, activeFilter }: CosmeticPickerFiltersProps) {
  const modalSearchQuery = useAppStore((s) => s.modalSearchQuery)
  const setModalRarityFilter = useAppStore((s) => s.setModalRarityFilter)
  const setModalSearchQuery = useAppStore((s) => s.setModalSearchQuery)
  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Cosmetics">
      <label className="relative block min-w-40 flex-1 basis-52 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input
          id="slotModalSearch"
          type="search"
          aria-label={isCompleteSet ? 'Search sets' : 'Search cosmetics'}
          className="w-full rounded-lg border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-xs text-white outline-none placeholder:text-slate-400 focus:border-purple-400"
          placeholder={isCompleteSet ? 'Search sets or pieces' : 'Search cosmetics'}
          autoComplete="off"
          value={modalSearchQuery}
          onChange={(e) => setModalSearchQuery(e.target.value)}
        />
      </label>
      {tabs.length > 0 && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Rarity">
          {(['all', ...tabs] as const).map((rarity) => (
            <button
              key={rarity}
              type="button"
              aria-pressed={activeFilter === rarity}
              data-rarity={rarity}
              className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
                activeFilter === rarity
                  ? 'border-purple-500/50 bg-purple-500/20 text-white'
                  : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
              }`}
              onClick={() => setModalRarityFilter(rarity)}
            >
              {rarity === 'all' ? 'All' : RARITY_CONFIG[rarity].name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default CosmeticPickerFilters
