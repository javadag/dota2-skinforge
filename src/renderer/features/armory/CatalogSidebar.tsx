import { cn } from 'cn'
import { Search, Sparkles, Star } from 'lucide-react'
import { formatCatalogName } from '../../../shared/armory/armoryCatalog'
import { getHeroAttribute } from '../../../shared/armory/attributes'
import { useAppStore, type AttributeFilter } from '../../state/useAppStore'
import CatalogSidebarItem from './CatalogSidebarItem'

const CatalogSidebar = () => {
  const heroes = useAppStore((s) => s.heroes)
  const categories = useAppStore((s) => s.categories)
  const selectedHero = useAppStore((s) => s.selectedHero)
  const setSelectedHero = useAppStore((s) => s.setSelectedHero)
  const activeCategoryGroup = useAppStore((s) => s.activeCategoryGroup)
  const attrFilter = useAppStore((s) => s.attrFilter)
  const setAttrFilter = useAppStore((s) => s.setAttrFilter)
  const searchQuery = useAppStore((s) => s.searchQuery)
  const setSearchQuery = useAppStore((s) => s.setSearchQuery)
  const equippedOnly = useAppStore((s) => s.equippedOnly)
  const toggleEquippedOnly = useAppStore((s) => s.toggleEquippedOnly)
  const favoritesOnly = useAppStore((s) => s.favoritesOnly)
  const toggleFavoritesOnly = useAppStore((s) => s.toggleFavoritesOnly)
  const favoriteHeroes = useAppStore((s) => s.favoriteHeroes)
  const toggleFavoriteHero = useAppStore((s) => s.toggleFavoriteHero)
  const heroSlots = useAppStore((s) => s.heroSlots)
  const heroAbilityIcons = useAppStore((s) => s.heroAbilityIcons)

  const query = searchQuery.toLowerCase().trim()
  const favoriteSet = new Set(favoriteHeroes)
  const isHeroGroup = activeCategoryGroup === 'hero'
  const listToFilter = isHeroGroup ? heroes : categories.filter((c) => c.group === activeCategoryGroup)

  const filtered = listToFilter
    .filter((h) => {
      const isHero = !h.group
      if (isHero && isHeroGroup) {
        const heroAttr = h.attribute ?? getHeroAttribute(h.tag)
        if (attrFilter !== 'all' && heroAttr !== attrFilter) return false
        if (favoritesOnly && !favoriteSet.has(h.tag)) return false
      }
      if (equippedOnly) {
        const hasSlots = Object.keys(heroSlots[h.tag] || {}).length > 0
        const hasIcons = Object.keys(heroAbilityIcons[h.tag] || {}).length > 0
        if (!hasSlots && !hasIcons) return false
      }
      if (query) {
        const displayName = h.name ?? formatCatalogName(h.tag)
        const matchName = h.tag.toLowerCase().includes(query) || displayName.toLowerCase().includes(query)
        const matchAlias = h.alias && h.alias.some((a) => a.toLowerCase().includes(query))
        if (!matchName && !matchAlias) return false
      }
      return true
    })
    .sort((a, b) => {
      if (!isHeroGroup) return 0
      const favDiff = Number(favoriteSet.has(b.tag)) - Number(favoriteSet.has(a.tag))
      return favDiff
    })

  return (
    <div className="w-72 h-full flex flex-col shrink-0 border-r border-white/5 bg-[#0e121d]/50">
      <div className="px-3.5 py-3 border-b border-white/5 relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-6 pointer-events-none" />
        <input
          type="text"
          id="heroSearch"
          className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-slate-400 outline-none focus:border-purple-500/50 transition-colors"
          placeholder="Search heroes, creeps, music, weather..."
          autoComplete="off"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {isHeroGroup && (
        <div className="px-3 py-2 border-b border-white/5 flex gap-1 bg-black/10" id="heroAttrFilters">
          {(['all', 'str', 'agi', 'int', 'uni'] as AttributeFilter[]).map((attr) => (
            <button
              key={attr}
              type="button"
              className={cn(
                'hf-btn flex-1 py-1 text-center rounded text-[11px] font-semibold transition-all border cursor-pointer',
                attrFilter === attr
                  ? 'bg-purple-500/20 text-white border-purple-500/40 shadow-[0_0_8px_rgba(139,92,246,0.3)]'
                  : 'bg-white/5 text-slate-400 border-transparent hover:text-white hover:bg-white/10'
              )}
              data-attr={attr}
              onClick={() => setAttrFilter(attr)}
            >
              {attr.toUpperCase()}
            </button>
          ))}
        </div>
      )}

      <div className="px-3 py-1.5 border-b border-white/5 flex gap-1.5 bg-black/15">
        <button
          type="button"
          aria-pressed={equippedOnly}
          className={cn(
            'flex-1 flex items-center justify-center gap-1.5 py-1 rounded text-[11px] font-semibold border transition-all cursor-pointer',
            equippedOnly
              ? 'bg-purple-500/20 text-purple-200 border-purple-500/40'
              : 'bg-white/5 text-slate-400 border-transparent hover:text-white hover:bg-white/10'
          )}
          onClick={toggleEquippedOnly}
        >
          <Sparkles className="w-3 h-3" />
          <span>Equipped</span>
        </button>
        {isHeroGroup && (
          <button
            type="button"
            aria-pressed={favoritesOnly}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 py-1 rounded text-[11px] font-semibold border transition-all cursor-pointer',
              favoritesOnly
                ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                : 'bg-white/5 text-slate-400 border-transparent hover:text-white hover:bg-white/10'
            )}
            onClick={toggleFavoritesOnly}
          >
            <Star className={cn('w-3 h-3', favoritesOnly && 'fill-current')} />
            <span>Favorites</span>
          </button>
        )}
      </div>

      <div id="heroListScroll" className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
        {filtered.map((h) => (
          <CatalogSidebarItem
            key={h.tag}
            entry={h}
            isSelected={selectedHero?.tag === h.tag}
            isFavorite={favoriteSet.has(h.tag)}
            slotCount={Object.keys(heroSlots[h.tag] || {}).length}
            iconCount={Object.keys(heroAbilityIcons[h.tag] || {}).length}
            onSelect={() => setSelectedHero(h)}
            onToggleFavorite={() => toggleFavoriteHero(h.tag)}
          />
        ))}
        {filtered.length === 0 && <p className="py-8 text-center text-xs text-slate-400">No matching entries.</p>}
      </div>
    </div>
  )
}

export default CatalogSidebar
