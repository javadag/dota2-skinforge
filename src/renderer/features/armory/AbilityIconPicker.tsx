import { Check, RotateCcw, Search } from 'lucide-react'
import { useState } from 'react'
import type { AbilityIconPreview, HeroAbilityIcons } from '../../../shared/armory/abilityIcons'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import Icon, { formatAbilityIconName as iconName } from './AbilityIconImage'

const PAGE_SIZE = 96

interface AbilityIconPickerProps {
  ability: AbilityIconPreview
  data: HeroAbilityIcons
  override?: string
  onChoose: (icon?: string) => void
  onClose: () => void
}

function AbilityIconPicker({ ability, data, override, onChoose, onClose }: AbilityIconPickerProps) {
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const active = override ?? ability.equippedIcon
  const scope = showAll ? data.catalog : data.related
  const lead = [ability.defaultIcon, ability.equippedIcon, active].filter((icon) => data.catalog.includes(icon))
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const filtered = [...new Set([...lead, ...scope])].filter((icon) =>
    terms.every((term) => iconName(icon).includes(term) || icon.includes(term))
  )

  return (
    <Modal isOpen onClose={onClose} title={ability.name} subtitle="Choose an ability icon" maxWidth="max-w-4xl">
      <div className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-40 flex-1 items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2 focus-within:border-purple-400">
            <Search aria-hidden="true" className="size-4 text-slate-400" />
            <input
              autoFocus
              aria-label="Search icons"
              placeholder="Search icons"
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-400"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setLimit(PAGE_SIZE)
              }}
            />
          </label>
          <select
            aria-label="Icon library"
            className="rounded-lg border border-white/10 bg-[#192131] px-2 py-2 text-sm text-white"
            value={showAll ? 'all' : 'hero'}
            onChange={(event) => {
              setShowAll(event.target.value === 'all')
              setLimit(PAGE_SIZE)
            }}
          >
            <option value="hero">Hero icons</option>
            <option value="all">All icons</option>
          </select>
          <Button variant="ghost" size="sm" disabled={!override} onClick={() => onChoose()}>
            <RotateCcw className="size-3.5" /> Use loadout icon
          </Button>
        </div>
        <p className="text-xs text-slate-400" aria-live="polite">
          {filtered.length} icons
        </p>
        {filtered.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2">
            {filtered.slice(0, limit).map((icon) => {
              const selected = icon === active
              const name = icon === ability.defaultIcon ? `Default · ${ability.name}` : iconName(icon)
              return (
                <button
                  key={icon}
                  type="button"
                  title={name}
                  aria-label={name}
                  aria-pressed={selected}
                  onClick={() => onChoose(icon)}
                  className={`relative flex aspect-square cursor-pointer overflow-hidden rounded-lg border-2 bg-black/30 focus-visible:outline-2 focus-visible:outline-purple-300 ${selected ? 'border-purple-400' : 'border-white/10 hover:border-white/40'}`}
                >
                  <Icon icon={icon} />
                  {selected && (
                    <Check aria-hidden="true" className="absolute right-1 top-1 size-4 rounded-full bg-purple-600 p-0.5 text-white" />
                  )}
                  {icon === ability.defaultIcon && (
                    <span className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-[10px] text-white">Default</span>
                  )}
                </button>
              )
            })}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-slate-400">No icons match your search.</p>
        )}
        {filtered.length > limit && (
          <Button variant="ghost" size="sm" onClick={() => setLimit(limit + PAGE_SIZE)}>
            Show more
          </Button>
        )}
      </div>
    </Modal>
  )
}

export default AbilityIconPicker
