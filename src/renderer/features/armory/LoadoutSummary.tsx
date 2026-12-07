import { Save, Trash2 } from 'lucide-react'
import type { HeroSet } from '../../../shared/armory/heroSets'
import { getRarityConfig } from '../../../shared/armory/rarityConfig'
import Button from '../../components/ui/Button'
import { useAppStore } from '../../state/useAppStore'
import { isHeroPresetActive } from '../presets/state/readSavedPresets'
import type { HeroStance } from './state/loadoutSlots'

interface LoadoutSummaryProps {
  heroTag: string
  isHero: boolean
  equippedSet?: HeroSet
  modifiedCount: number
  visibleSlotCount: number
  currentSlots: Record<string, string>
  currentStance: HeroStance
}

function LoadoutSummary({
  heroTag,
  isHero,
  equippedSet,
  modifiedCount,
  visibleSlotCount,
  currentSlots,
  currentStance
}: LoadoutSummaryProps) {
  const heroCustomizations = useAppStore((s) => s.heroCustomizations)
  const heroAbilityIcons = useAppStore((s) => s.heroAbilityIcons)
  const heroPresets = useAppStore((s) => s.heroPresets)
  const openPresetModal = useAppStore((s) => s.openPresetModal)
  const applyHeroPreset = useAppStore((s) => s.applyHeroPreset)
  const deleteHeroPreset = useAppStore((s) => s.deleteHeroPreset)
  const openConfirm = useAppStore((s) => s.openConfirm)
  const currentHeroPresets = isHero ? heroPresets[heroTag] || [] : []
  const currentCustomizations = heroCustomizations[heroTag]
  const currentAbilityIcons = heroAbilityIcons[heroTag]

  return (
    <>
      {/* Active Set Preview */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10 mt-auto">
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400">Active cosmetic set:</span>
          <span id="asbSetName" className="font-semibold text-purple-300">
            {equippedSet
              ? `${equippedSet.name} (${getRarityConfig({ rarity: equippedSet.rarity }).name} Set)`
              : modifiedCount > 0
                ? `Custom Loadout (${modifiedCount}/${visibleSlotCount} modified)`
                : 'Default Equipment Loadout'}
          </span>
        </div>
        {isHero && (
          <Button id="btnSaveAsPreset" variant="ghost" size="sm" onClick={() => openPresetModal(heroTag)}>
            <Save className="w-3.5 h-3.5" />
            <span>Save as Hero Preset</span>
          </Button>
        )}
      </div>

      {/* Saved Hero Presets */}
      {isHero && currentHeroPresets.length > 0 && (
        <div id="heroPresetsList" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {currentHeroPresets.map((preset) => {
            const slotCount = Object.keys(preset.slots).length
            const iconCount = Object.keys(preset.abilityIcons || {}).length
            const isActive = isHeroPresetActive(preset, currentStance, currentSlots, currentCustomizations, currentAbilityIcons)
            const subtitleParts = [
              preset.stance === 'persona' ? 'Persona preset' : 'Hero preset',
              slotCount > 0 ? `${slotCount} ${slotCount === 1 ? 'slot' : 'slots'}` : 'Default'
            ]
            if (iconCount > 0) subtitleParts.push(`${iconCount} ${iconCount === 1 ? 'icon' : 'icons'}`)

            return (
              <div
                key={preset.id}
                className={`group flex items-center justify-between gap-2 rounded-xl border transition-all ${
                  isActive
                    ? 'bg-purple-500/15 border-purple-500/50 shadow-[0_0_12px_rgba(139,92,246,0.18)]'
                    : 'bg-white/5 border-white/10 hover:border-white/25 hover:bg-white/8'
                }`}
              >
                <button
                  type="button"
                  className="flex-1 min-w-0 p-3 text-left cursor-pointer"
                  onClick={() => applyHeroPreset(heroTag, preset)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-white truncate">{preset.name}</span>
                    {isActive && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/25 text-purple-200 border border-purple-400/30">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 truncate mt-0.5">{subtitleParts.join(' · ')}</div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete hero preset ${preset.name}`}
                  className="mr-2 p-1.5 rounded-lg text-slate-400 opacity-70 hover:opacity-100 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
                  onClick={() => {
                    void (async () => {
                      if (
                        await openConfirm({
                          title: 'Delete Hero Preset',
                          message: `Delete hero preset "${preset.name}"?`,
                          confirmText: 'Delete',
                          danger: true
                        })
                      ) {
                        deleteHeroPreset(heroTag, preset.id)
                      }
                    })()
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

export default LoadoutSummary
