import { Pencil, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { HeroAbilityIcons } from '../../../shared/armory/abilityIcons'
import { useAppStore } from '../../state/useAppStore'
import AbilityIconPicker from './AbilityIconPicker'
import Icon from './AbilityIconImage'

interface AbilityIconsBarProps {
  hero: string
}

function AbilityIconsBar({ hero }: AbilityIconsBarProps) {
  const dotaPath = useAppStore((state) => state.dotaPath)
  const slots = useAppStore((state) => state.heroSlots[hero])
  const styles = useAppStore((state) => state.heroCustomizations[hero])
  const overrides = useAppStore((state) => state.heroAbilityIcons[hero])
  const setAbilityIcon = useAppStore((state) => state.setAbilityIcon)
  const resetHeroAbilityIcons = useAppStore((state) => state.resetHeroAbilityIcons)
  const [data, setData] = useState<HeroAbilityIcons | null>()
  const [editing, setEditing] = useState<string>()

  useEffect(() => {
    let active = true
    if (!window.skinforge?.getHeroAbilityIcons) {
      setData(null)
      return
    }
    window.skinforge.getHeroAbilityIcons(dotaPath, hero, slots ?? {}, styles ?? {}).then(
      (preview) => {
        if (active) setData(preview)
      },
      () => {
        if (active) setData(null)
      }
    )
    return () => {
      active = false
    }
  }, [dotaPath, hero, slots, styles])

  const ability = data?.abilities.find(({ id }) => id === editing)

  return (
    <section className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5" aria-label="Ability icons">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-200">Ability icons</h3>
        {overrides && (
          <button
            type="button"
            onClick={() => resetHeroAbilityIcons(hero)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded text-xs text-slate-300 hover:text-white focus-visible:outline-2 focus-visible:outline-purple-300"
          >
            <RotateCcw aria-hidden="true" className="size-3" /> Reset icons
          </button>
        )}
      </div>
      {data?.abilities.length ? (
        <div className="flex flex-wrap gap-2">
          {data.abilities.map((entry) => {
            const override = overrides?.[entry.id]
            const changed = entry.equippedIcon !== entry.defaultIcon
            const detail = override ? 'Custom icon' : changed ? (entry.source ?? 'From equipped cosmetics') : 'Default icon'
            const icon = override ?? entry.equippedIcon
            return (
              <button
                key={entry.id}
                type="button"
                aria-label={`${entry.name}. ${detail}. Change icon`}
                title={`${entry.name} · ${detail}`}
                onClick={() => setEditing(entry.id)}
                className={`group relative flex size-17 cursor-pointer overflow-hidden rounded-lg border-2 bg-black/30 focus-visible:outline-2 focus-visible:outline-purple-300 sm:size-19 ${override ? 'border-purple-400' : changed ? 'border-amber-400/80' : 'border-white/10 hover:border-white/40'}`}
              >
                <Icon key={icon} icon={icon} />
                <Pencil
                  aria-hidden="true"
                  className="absolute right-1 top-1 size-4 rounded bg-slate-950/80 p-0.5 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                />
                <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black via-black/80 to-transparent px-0.5 pb-0.5 pt-2 text-[10px] leading-tight text-white">
                  Ability {entry.slot}
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-400">
          {data === undefined ? 'Loading ability icons…' : 'Ability icons unavailable. Check your Dota 2 installation.'}
        </p>
      )}
      {data && ability && (
        <AbilityIconPicker
          key={ability.id}
          ability={ability}
          data={data}
          override={overrides?.[ability.id]}
          onChoose={(icon) => {
            setAbilityIcon(hero, ability.id, icon)
            setEditing(undefined)
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
    </section>
  )
}

export default AbilityIconsBar
