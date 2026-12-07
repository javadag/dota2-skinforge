import type { HeroSetItem } from '../../../../shared/armory/heroSets'
import { generateItemSvg } from '../../../utils/cardSvgGenerator'
import { formatSlotLabel } from '../../../utils/cosmeticPreview'
import { getItemImage } from '../../../utils/itemImages'
import type { CosmeticPreviewEntry } from './CosmeticPreviewModal'

interface PreviewSetPiecesProps {
  entry: Extract<CosmeticPreviewEntry, { kind: 'set' }>
  inspectedPiece: HeroSetItem | null
  inspectPiece: (piece: HeroSetItem | null) => void
}

function PreviewSetPieces({ entry, inspectedPiece, inspectPiece }: PreviewSetPiecesProps) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-300">Included Pieces ({entry.set.items.length})</span>
        {inspectedPiece && (
          <button
            type="button"
            onClick={() => inspectPiece(null)}
            className="cursor-pointer text-[11px] font-medium text-purple-300 hover:text-purple-200"
          >
            Back to set cover
          </button>
        )}
      </div>
      <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
        {entry.set.items.map((piece) => {
          const pieceKey = `${piece.slot}:${piece.name}`
          const isInspecting = inspectedPiece?.slot === piece.slot && inspectedPiece?.name === piece.name
          const pieceSrc = getItemImage(piece, piece.slot, entry.hero.tag, entry.hero)
          const pieceFallback = generateItemSvg(piece, piece.slot)
          return (
            <button
              key={pieceKey}
              type="button"
              onClick={() => inspectPiece(isInspecting ? null : piece)}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border p-1.5 text-left transition-colors ${
                isInspecting ? 'border-purple-400/60 bg-purple-500/20' : 'border-white/10 bg-black/25 hover:bg-white/10'
              }`}
            >
              <img
                src={pieceSrc}
                alt=""
                loading="lazy"
                className="h-8 w-12 shrink-0 rounded border border-white/10 bg-[#0a0e18] object-contain"
                onError={({ currentTarget }) => {
                  if (currentTarget.getAttribute('src') === pieceFallback) return
                  currentTarget.src = pieceFallback
                }}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-white" title={piece.name}>
                  {piece.name}
                </div>
                <div className="truncate text-[10px] text-slate-400">{formatSlotLabel(piece.slot)}</div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default PreviewSetPieces
