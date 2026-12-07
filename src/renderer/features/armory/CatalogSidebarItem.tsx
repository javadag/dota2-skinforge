import { cn } from 'cn'
import { Star } from 'lucide-react'
import type { CatalogEntry } from '../../../shared/armory/armory.types'
import { formatCatalogName } from '../../../shared/armory/armoryCatalog'
import { getAttrLabel, getHeroAttribute } from '../../../shared/armory/attributes'
import { FALLBACK_THUMBNAIL_SVG, resolveCatalogThumbnail } from '../../utils/itemImages'

interface CatalogSidebarItemProps {
  entry: CatalogEntry
  isSelected: boolean
  isFavorite: boolean
  slotCount: number
  iconCount: number
  onSelect: () => void
  onToggleFavorite: () => void
}

function getAttrDotColor(attr: string) {
  switch (attr) {
    case 'str':
      return 'bg-red-500 shadow-[0_0_6px_#ef4444]'
    case 'agi':
      return 'bg-emerald-400 shadow-[0_0_6px_#10b981]'
    case 'int':
      return 'bg-cyan-400 shadow-[0_0_6px_#06b6d4]'
    case 'uni':
      return 'bg-purple-400 shadow-[0_0_6px_#a855f7]'
    default:
      return 'bg-red-500'
  }
}

const CatalogSidebarItem = ({
  entry,
  isSelected,
  isFavorite,
  slotCount,
  iconCount,
  onSelect,
  onToggleFavorite
}: CatalogSidebarItemProps) => {
  const isHero = !entry.group
  const heroAttr = entry.attribute ?? getHeroAttribute(entry.tag)
  const hasMods = slotCount > 0 || iconCount > 0
  const badgeLabel =
    slotCount > 0 && iconCount > 0
      ? `${slotCount}s · ${iconCount}i`
      : slotCount > 0
        ? `${slotCount} ${slotCount === 1 ? 'slot' : 'slots'}`
        : `${iconCount} ${iconCount === 1 ? 'icon' : 'icons'}`
  const badgeTitle = [
    slotCount > 0 ? `${slotCount} ${slotCount === 1 ? 'slot' : 'slots'}` : '',
    iconCount > 0 ? `${iconCount} ability ${iconCount === 1 ? 'icon' : 'icons'}` : ''
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div
      className={cn(
        'hero-list-item group flex items-center gap-2.5 p-2 rounded-lg cursor-pointer transition-all border',
        isSelected
          ? 'bg-purple-500/15 border-purple-500/40 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
          : hasMods
            ? 'border-purple-500/25 hover:bg-white/5'
            : 'border-transparent hover:bg-white/5'
      )}
      onClick={onSelect}
    >
      <img
        src={resolveCatalogThumbnail(entry)}
        alt={entry.tag}
        loading="lazy"
        decoding="async"
        className={cn(
          'hero-item-thumb w-16 h-9 rounded-md border border-white/10 shrink-0',
          isHero ? 'object-cover' : 'object-contain p-1.5 bg-[#0f172a]'
        )}
        onError={(e) => {
          e.currentTarget.onerror = null
          e.currentTarget.src = FALLBACK_THUMBNAIL_SVG
        }}
      />
      <div className="flex-1 min-w-0">
        <span className="hero-item-name block text-xs font-semibold text-white truncate">{entry.name ?? formatCatalogName(entry.tag)}</span>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
          {isHero ? (
            <>
              <span className={cn('w-2 h-2 rounded-full shrink-0', getAttrDotColor(heroAttr))} />
              <span>{getAttrLabel(heroAttr)}</span>
            </>
          ) : (
            <span className="text-[10px] text-purple-400/90 font-medium capitalize">
              {entry.group ? entry.group.replace('_', ' & ') : 'Global'}
            </span>
          )}
        </div>
      </div>
      {hasMods && (
        <span
          title={badgeTitle}
          className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 shrink-0"
        >
          {badgeLabel}
        </span>
      )}
      {isHero && (
        <button
          type="button"
          aria-label={isFavorite ? `Unfavorite ${entry.name ?? entry.tag}` : `Favorite ${entry.name ?? entry.tag}`}
          title={isFavorite ? 'Remove from favorites' : 'Pin to favorites'}
          className={cn(
            'p-1 rounded transition-opacity cursor-pointer shrink-0',
            isFavorite ? 'text-amber-400 opacity-100' : 'text-slate-500 opacity-0 group-hover:opacity-100 hover:text-amber-300'
          )}
          onClick={(e) => {
            e.stopPropagation()
            onToggleFavorite()
          }}
        >
          <Star className={cn('w-3.5 h-3.5', isFavorite && 'fill-current')} />
        </button>
      )}
    </div>
  )
}

export default CatalogSidebarItem
