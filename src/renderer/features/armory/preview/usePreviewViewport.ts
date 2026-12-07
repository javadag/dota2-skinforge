import { useRef, useState } from 'react'
import { clampPanOffset } from '../../../utils/cosmeticPreview'

export function usePreviewViewport() {
  const [zoom, setZoom] = useState<number>(1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const dragOriginRef = useRef<{ pointerX: number; pointerY: number; panX: number; panY: number } | null>(null)
  const applyZoom = (nextZoom: number) => {
    setZoom(nextZoom)
    if (nextZoom <= 1) {
      setPan({ x: 0, y: 0 })
      return
    }
    const rect = frameRef.current?.getBoundingClientRect()
    if (!rect) return
    setPan((prev) => ({
      x: clampPanOffset(prev.x, rect.width, nextZoom),
      y: clampPanOffset(prev.y, rect.height, nextZoom)
    }))
  }

  const resetView = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  return { zoom, pan, dragging, frameRef, dragOriginRef, applyZoom, resetView, setDragging, setPan }
}
