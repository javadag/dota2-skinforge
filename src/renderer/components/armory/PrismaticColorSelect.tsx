import { Check, Palette, RotateCcw, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { CatalogEntry } from '../../../shared/armory/armoryCatalog'
import {
  findPrismaticGemByHex,
  getPrismaticConfigByName,
  hexToRgb,
  normalizeHexColor,
  OFFICIAL_PRISMATIC_GEMS,
  rgbToHex
} from '../../../shared/armory/prismaticGems'
import { useAppStore } from '../../state/useAppStore'
import { Modal } from '../ui/Modal'

interface PrismaticColorSelectProps {
  hero: CatalogEntry
  slotId: string
  itemName: string
}

/**
 * Prismatic Gem & Custom Color Picker for supported Arcanas (e.g. Terrorblade).
 * Renders a compact trigger on the slot card and opens a modal with all 42 official
 * Dota 2 Prismatic Gems, a custom HEX/RGB picker, live preview, and Reset to Default.
 */
export const PrismaticColorSelect = ({ hero, slotId, itemName }: PrismaticColorSelectProps) => {
  const heroCustomizations = useAppStore((s) => s.heroCustomizations)
  const setSlotCustomization = useAppStore((s) => s.setSlotCustomization)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [hexDraft, setHexDraft] = useState('')

  const config = getPrismaticConfigByName(itemName)

  const filteredGems = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return OFFICIAL_PRISMATIC_GEMS
    return OFFICIAL_PRISMATIC_GEMS.filter((gem) => gem.name.toLowerCase().includes(q) || gem.hex.toLowerCase().includes(q))
  }, [search])

  if (!config) return null

  const savedHex = normalizeHexColor(heroCustomizations[hero.tag]?.[slotId]?.prismaticColor)
  const activeHex = savedHex ?? config.defaultHex
  const activeGem = findPrismaticGemByHex(activeHex)
  const [r, g, b] = hexToRgb(activeHex)
  const isDefault = activeHex === config.defaultHex

  const applyColor = (hex: string | undefined) => {
    const normalized = normalizeHexColor(hex)
    const nextValue = !normalized || normalized === config.defaultHex ? undefined : normalized
    setSlotCustomization(hero.tag, slotId, { prismaticColor: nextValue })
    setHexDraft(normalized ?? config.defaultHex)
  }

  const openModal = () => {
    setHexDraft(activeHex)
    setSearch('')
    setOpen(true)
  }

  const handleHexInput = (value: string) => {
    setHexDraft(value)
    const valid = normalizeHexColor(value)
    if (valid) applyColor(valid)
  }

  const handleRgbChange = (channel: 0 | 1 | 2, raw: string) => {
    const parsed = Number.parseInt(raw, 10)
    const clamped = Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(255, parsed))
    const next: [number, number, number] = [r, g, b]
    next[channel] = clamped
    applyColor(rgbToHex(next[0], next[1], next[2]))
  }

  const activeLabel = activeGem ? activeGem.name : `Custom ${activeHex}`

  return (
    <div className="relative w-full" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={openModal}
        title={`Prismatic Color: ${activeLabel} (${activeHex})`}
        className="mt-1 w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border border-purple-500/40 bg-purple-950/50 hover:bg-purple-900/60 hover:border-purple-400/60 transition-colors cursor-pointer"
      >
        <span
          className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
          style={{ backgroundColor: activeHex, boxShadow: `0 0 8px ${activeHex}` }}
        />
        <span className="text-[11px] font-semibold text-purple-200 truncate flex-1 text-left">{activeLabel}</span>
        <Palette className="w-3.5 h-3.5 text-purple-400 shrink-0" />
      </button>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Prismatic Gem Color"
        subtitle={`${itemName} — choose an official Prismatic Gem or any custom color`}
        maxWidth="max-w-2xl"
        bodyClassName="p-5 space-y-5"
      >
        {/* Live Preview & Reset Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/3 p-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-12 h-12 rounded-xl border border-white/25 shrink-0 transition-all"
              style={{
                background: `radial-gradient(circle at 35% 35%, #ffffff66, ${activeHex} 55%, #00000088)`,
                boxShadow: `0 0 22px ${activeHex}80`
              }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white truncate">{activeGem ? activeGem.name : 'Custom Color'}</span>
                {isDefault && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-200 border border-purple-400/30">
                    Default
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-slate-400 font-mono">
                {activeHex} · RGB({r}, {g}, {b})
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isDefault}
            onClick={() => applyColor(undefined)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Default
          </button>
        </div>

        {/* Custom Color Picker (Native Color + HEX + RGB) */}
        <div className="rounded-xl border border-white/10 bg-white/2 p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Custom Color</div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="color"
                aria-label="Pick custom color"
                value={activeHex}
                onChange={(e) => applyColor(e.target.value)}
                className="w-10 h-9 rounded-lg border border-white/15 bg-transparent cursor-pointer"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase text-slate-400">HEX</span>
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => handleHexInput(e.target.value)}
                onBlur={() => setHexDraft(activeHex)}
                maxLength={7}
                spellCheck={false}
                placeholder="#FF3C28"
                className="w-24 px-2.5 py-1.5 rounded-lg border border-white/15 bg-slate-950/70 text-xs font-mono text-white focus:outline-none focus:border-purple-400"
              />
            </label>

            {(['R', 'G', 'B'] as const).map((label, idx) => {
              const val = idx === 0 ? r : idx === 1 ? g : b
              return (
                <label key={label} className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-400">{label}</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={val}
                    onChange={(e) => handleRgbChange(idx as 0 | 1 | 2, e.target.value)}
                    className="w-16 px-2 py-1.5 rounded-lg border border-white/15 bg-slate-950/70 text-xs font-mono text-white focus:outline-none focus:border-purple-400"
                  />
                </label>
              )
            })}
          </div>
        </div>

        {/* Official Prismatic Gems Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Official Prismatic Gems ({OFFICIAL_PRISMATIC_GEMS.length})
            </span>
            <div className="relative w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter gems..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-white/10 bg-slate-950/70 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
            {filteredGems.map((gem) => {
              const selected = activeHex === gem.hex
              return (
                <button
                  key={gem.id}
                  type="button"
                  onClick={() => applyColor(gem.hex)}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-purple-400 bg-purple-500/20 text-white'
                      : 'border-white/10 bg-white/2 text-slate-300 hover:bg-white/[0.07] hover:border-white/20'
                  }`}
                >
                  <span
                    className="w-5 h-5 rounded-full border border-white/25 shrink-0"
                    style={{ backgroundColor: gem.hex, boxShadow: `0 0 8px ${gem.hex}88` }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{gem.name}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{gem.hex}</div>
                  </div>
                  {selected && <Check className="w-3.5 h-3.5 text-purple-300 shrink-0" />}
                </button>
              )
            })}
            {filteredGems.length === 0 && (
              <div className="col-span-full py-6 text-center text-xs text-slate-400">No Prismatic Gems match &ldquo;{search}&rdquo;.</div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  )
}
