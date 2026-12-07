import { cn } from 'cn'
import { CornerDownLeft, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { isArmoryCategoryGroup } from '../../../shared/armory/categories'
import { resolveArmoryEntry } from '../../../shared/armory/armoryCatalog'
import { getRarityConfig } from '../../../shared/armory/rarityConfig'
import Modal from '../../components/ui/Modal'
import { useAppStore } from '../../state/useAppStore'
import { searchGlobalArmory, type GlobalSearchResult } from '../../../shared/armory/globalSearch'
import { isPersonaSlotId } from './state/loadoutSlots'

const GlobalSearchModal = () => {
  const isOpen = useAppStore((s) => s.isGlobalSearchOpen)
  const setOpen = useAppStore((s) => s.setGlobalSearchOpen)
  const heroes = useAppStore((s) => s.heroes)
  const categories = useAppStore((s) => s.categories)
  const setTab = useAppStore((s) => s.setTab)
  const setSelectedHero = useAppStore((s) => s.setSelectedHero)
  const setHeroActiveStance = useAppStore((s) => s.setHeroActiveStance)
  const openSlotModal = useAppStore((s) => s.openSlotModal)
  const setModalSearchQuery = useAppStore((s) => s.setModalSearchQuery)

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!isOpen)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, setOpen])

  useEffect(() => {
    if (isOpen) {
      setQuery('')
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [isOpen])

  const results = useMemo(() => searchGlobalArmory(query, heroes, categories, 40), [query, heroes, categories])

  const selectResult = (result: GlobalSearchResult) => {
    const group = result.entry.group && isArmoryCategoryGroup(result.entry.group) ? result.entry.group : 'hero'
    setTab('heroes', group)
    setSelectedHero(result.entry)

    if (result.slot) {
      if (!result.entry.group && isPersonaSlotId(result.slot.slot)) {
        setHeroActiveStance(result.entry.tag, 'persona')
      }
      const armory = resolveArmoryEntry(result.entry.tag, result.entry)
      const isInlineSingleSlot = Boolean(result.entry.group) && (armory?.slots.length ?? 0) === 1
      if (isInlineSingleSlot) {
        setModalSearchQuery(result.searchPrefill ?? '')
      } else {
        openSlotModal(result.entry, result.slot)
        if (result.searchPrefill) setModalSearchQuery(result.searchPrefill)
      }
    }
    setOpen(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, results.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault()
      selectResult(results[activeIndex])
    }
  }

  return (
    <Modal
      id="globalSearchModal"
      isOpen={isOpen}
      onClose={() => setOpen(false)}
      maxWidth="max-w-xl"
      bodyClassName="flex flex-col overflow-hidden"
    >
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-white/10">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={handleKeyDown}
          placeholder="Jump to any hero, set, Arcana, terrain, courier..."
          className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 outline-none"
          autoComplete="off"
        />
        <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-slate-400">ESC</kbd>
      </div>

      <div className="max-h-96 overflow-y-auto p-2 flex flex-col gap-1">
        {results.map((result, idx) => {
          const rarity = result.rarity ? getRarityConfig({ rarity: result.rarity }) : null
          const isActive = idx === activeIndex
          return (
            <button
              key={result.id}
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => selectResult(result)}
              className={cn(
                'w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer',
                isActive ? 'bg-purple-500/20 text-white' : 'text-slate-200 hover:bg-white/5'
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{result.title}</div>
                <div className="text-[11px] text-slate-400 truncate">{result.subtitle}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {rarity && (
                  <span
                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-white/10 bg-black/30"
                    style={{ color: rarity.color }}
                  >
                    {rarity.name}
                  </span>
                )}
                {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-purple-300" />}
              </div>
            </button>
          )
        })}
        {results.length === 0 && (
          <div className="py-10 text-center text-xs text-slate-400">No heroes, sets, or cosmetics match &ldquo;{query}&rdquo;.</div>
        )}
      </div>
    </Modal>
  )
}

export default GlobalSearchModal
