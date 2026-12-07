interface PrismaticColorFieldsProps {
  activeHex: string
  hexDraft: string
  rgb: [number, number, number]
  applyColor: (hex: string) => void
  handleHexInput: (value: string) => void
  handleRgbChange: (channel: 0 | 1 | 2, raw: string) => void
  resetHexDraft: () => void
}

function PrismaticColorFields({
  activeHex,
  hexDraft,
  rgb: [r, g, b],
  applyColor,
  handleHexInput,
  handleRgbChange,
  resetHexDraft
}: PrismaticColorFieldsProps) {
  return (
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
            onBlur={resetHexDraft}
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
  )
}

export default PrismaticColorFields
