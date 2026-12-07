import { Check, Play, RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { countAbilityIconOverrides } from '../../../shared/armory/abilityIcons'
import { CATEGORY_META } from '../../../shared/armory/categories'
import { countEquippedSlots } from '../../features/armory/state/loadoutSlots'
import { computeLoadoutSignature } from '../../state/slices/loadoutSignature'
import { useAppStore } from '../../state/useAppStore'
import Button from '../ui/Button'
import TopbarBanners from './TopbarBanners'

const Topbar = () => {
  const activeTab = useAppStore((s) => s.activeTab)
  const activeCategoryGroup = useAppStore((s) => s.activeCategoryGroup)
  const status = useAppStore((s) => s.status)
  const isBusy = useAppStore((s) => s.isBusy)

  const launchDota = useAppStore((s) => s.launchDota)
  const applyMods = useAppStore((s) => s.applyMods)
  const restoreMods = useAppStore((s) => s.restoreMods)
  const refreshStatus = useAppStore((s) => s.refreshStatus)
  const clearAllEquippedSlots = useAppStore((s) => s.clearAllEquippedSlots)
  const heroSlots = useAppStore((s) => s.heroSlots)
  const heroActiveStance = useAppStore((s) => s.heroActiveStance)
  const heroCustomizations = useAppStore((s) => s.heroCustomizations)
  const heroAbilityIcons = useAppStore((s) => s.heroAbilityIcons)
  const lastAppliedSignature = useAppStore((s) => s.lastAppliedSignature)
  const setGlobalSearchOpen = useAppStore((s) => s.setGlobalSearchOpen)

  const totalEquipped = countEquippedSlots(heroSlots)
  const totalChanges = totalEquipped + countAbilityIconOverrides(heroAbilityIcons)
  const currentSignature = useMemo(
    () => computeLoadoutSignature(heroSlots, heroActiveStance, heroCustomizations, heroAbilityIcons),
    [heroSlots, heroActiveStance, heroCustomizations, heroAbilityIcons]
  )
  const hasUnappliedChanges =
    totalChanges > 0 && (!status?.installed || (lastAppliedSignature !== null && currentSignature !== lastAppliedSignature))

  const appInfo = (typeof window !== 'undefined' && window.appInfo) || {
    name: 'Dota 2 SkinForge'
  }

  let title = 'Heroes & Cosmetics'
  let sub = 'Select a hero or category to configure per-slot cosmetics'

  if (activeTab === 'heroes') {
    const meta = CATEGORY_META[activeCategoryGroup] || CATEGORY_META.hero
    title = meta.title
    sub = meta.sub
  } else if (activeTab === 'presets') {
    title = 'Cosmetic Presets'
    sub = 'Manage and quickly apply full loadout presets'
  } else if (activeTab === 'launch') {
    title = 'Steam Launch Options'
    sub = 'Tweak launch flags for optimal FPS and engine startup'
  } else if (activeTab === 'settings') {
    title = 'Preferences & Storage'
    sub = 'Configure game directories and automation rules'
  } else if (activeTab === 'about') {
    title = `About ${appInfo.name}`
    sub = 'Architecture and safety guarantees'
  }

  return (
    <>
      <header className="h-16 px-6 flex items-center justify-between border-b border-white/5 bg-[#0e121d]/85 backdrop-blur-md z-10 shrink-0">
        <div className="flex flex-col">
          <span id="topbarTitle" className="text-base font-bold tracking-tight text-white">
            {title}
          </span>
          <span id="topbarSub" className="text-[11px] text-slate-400">
            {sub}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            id="dotaRunningPill"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-emerald-400 border border-emerald-500/30 bg-emerald-500/10 ${
              status?.dotaRunning ? '' : 'hidden'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981] animate-pulse" /> Dota 2 Running
          </div>

          <Button
            id="btnGlobalSearch"
            variant="ghost"
            size="sm"
            title="Quick search heroes, sets, and cosmetics (Ctrl+K)"
            onClick={() => setGlobalSearchOpen(true)}
          >
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <kbd className="text-[10px] font-mono text-slate-400">Ctrl+K</kbd>
          </Button>

          <Button id="btnPlayDota" variant="play" title="Launch Dota 2 via Steam" onClick={launchDota}>
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play</span>
          </Button>

          <Button
            id="btnApplyAll"
            variant="primary"
            glow
            disabled={isBusy}
            title={hasUnappliedChanges ? 'You have unapplied cosmetic changes' : 'Build and apply selected cosmetics'}
            onClick={applyMods}
          >
            <Check className="w-4 h-4" />
            <span>Apply Mods</span>
            {hasUnappliedChanges && (
              <span aria-label="Unapplied changes" className="w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_8px_#fcd34d] animate-pulse" />
            )}
          </Button>

          <Button
            id="btnClearAllSlots"
            variant="ghost"
            disabled={isBusy || totalChanges === 0}
            title={
              totalChanges > 0 ? 'Clear equipped cosmetics and ability icon overrides' : 'No cosmetics or ability icon overrides selected'
            }
            onClick={clearAllEquippedSlots}
          >
            <Trash2 className="w-4 h-4 text-slate-400" />
            <span>Clear All</span>
            {totalChanges > 0 && (
              <span className="text-[10px] bg-white/10 px-1.5 py-0.5 rounded-full text-slate-300 font-mono">{totalChanges}</span>
            )}
          </Button>

          <Button
            id="btnRestore"
            variant="ghost"
            disabled={isBusy}
            title="Restore clean original Dota 2 game files (uninstalls mods from Dota 2)"
            onClick={restoreMods}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restore</span>
          </Button>

          <Button id="btnRefreshTop" variant="icon" title="Refresh Status" onClick={refreshStatus}>
            <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </header>

      <TopbarBanners />
    </>
  )
}

export default Topbar
