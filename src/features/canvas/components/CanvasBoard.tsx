import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { drawStroke } from '../utils/drawing'
import { useCanvasSize } from '../hooks/useCanvasSize'
import { DEFAULT_SIZE } from '@/features/shapes/constants'
import type { ShapeType } from '@/features/shapes/types'
import type { Point, Stroke, Tool } from '../types'

interface LineDrag {
  start: Point
  current: Point
}

interface CanvasBoardProps {
  strokes: Stroke[]
  tool: Tool
  color: string
  size: number
  onStrokeComplete: (points: Point[]) => void
  onShapeCreate: (type: ShapeType, x: number, y: number, width: number, height: number) => void
}

export function CanvasBoard({
  strokes,
  tool,
  color,
  size,
  onStrokeComplete,
  onShapeCreate,
}: CanvasBoardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [activePoints, setActivePoints] = useState<Point[] | null>(null)
  const [lineDrag, setLineDrag] = useState<LineDrag | null>(null)

  // Pointermove can fire 100+ times/sec, far faster than React and the
  // canvas need to re-render. Raw points are buffered here and flushed
  // into state once per animation frame (see flushPending), which caps
  // re-renders at display refresh rate without dropping any input.
  const pendingPoints = useRef<Point[]>([])
  const rafRef = useRef<number | null>(null)

  const flushPending = useCallback(() => {
    rafRef.current = null
    if (pendingPoints.current.length === 0) return
    const toAdd = pendingPoints.current
    pendingPoints.current = []
    setActivePoints((prev) => (prev ? [...prev, ...toAdd] : toAdd))
  }, [])

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
  }, [])

  const render = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const dpr = window.devicePixelRatio || 1
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr)

    for (const stroke of strokes) {
      drawStroke(ctx, stroke.points, stroke.color, stroke.size)
    }
    if (activePoints) {
      drawStroke(ctx, activePoints, color, size)
    }
    // Rectangle/circle/text shapes render in ShapeLayer (SVG), not here --
    // they're separate DOM nodes so they can be individually draggable.
    // The in-progress line preview is the one exception: it's not a real
    // shape yet (no id, nothing to drag) until the drag completes, so a
    // plain canvas stroke is simplest.
    if (lineDrag) {
      ctx.strokeStyle = color
      ctx.lineWidth = size
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(lineDrag.start.x, lineDrag.start.y)
      ctx.lineTo(lineDrag.current.x, lineDrag.current.y)
      ctx.stroke()
    }
  }, [strokes, activePoints, color, size, lineDrag])

  useEffect(() => {
    render()
  }, [render])

  // useCanvasSize needs to call the *latest* render after every resize
  // (see its comment for why), but shouldn't tear down and re-create its
  // ResizeObserver every time strokes/color/size change -- so it's handed
  // a stable callback that reads render through a ref instead of `render`
  // itself.
  const renderRef = useRef(render)
  useEffect(() => {
    renderRef.current = render
  })
  const handleResize = useCallback(() => renderRef.current(), [])
  useCanvasSize(canvasRef, handleResize)

  const toPoint = (rect: DOMRect, clientX: number, clientY: number, pressure: number): Point => ({
    x: clientX - rect.left,
    y: clientY - rect.top,
    pressure: pressure || 0.5,
  })

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const point = toPoint(rect, e.clientX, e.clientY, e.pressure)

    if (tool === 'pen') {
      e.currentTarget.setPointerCapture(e.pointerId)
      pendingPoints.current = []
      setActivePoints([point])
      return
    }

    if (tool === 'line') {
      e.currentTarget.setPointerCapture(e.pointerId)
      setLineDrag({ start: point, current: point })
      return
    }

    // rectangle / circle / text: placed immediately at a fixed default
    // size, centered on the click -- see features/shapes/constants.ts for
    // why a click-to-place gesture was chosen over click-drag-to-size.
    const { width, height } = DEFAULT_SIZE[tool as ShapeType]
    onShapeCreate(tool as ShapeType, point.x - width / 2, point.y - height / 2, width, height)
  }

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()

    if (tool === 'pen') {
      if (!activePoints) return
      // getCoalescedEvents() returns every raw OS-level pointer sample
      // batched since the last event, not just the latest one -- using it
      // preserves full input fidelity (sharp corners, fast strokes) even
      // though we only render once per animation frame.
      const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]
      for (const ev of events) {
        pendingPoints.current.push(toPoint(rect, ev.clientX, ev.clientY, ev.pressure))
      }
      if (rafRef.current == null) {
        rafRef.current = requestAnimationFrame(flushPending)
      }
      return
    }

    if (tool === 'line' && lineDrag) {
      const point = toPoint(rect, e.clientX, e.clientY, e.pressure)
      setLineDrag((prev) => (prev ? { ...prev, current: point } : prev))
    }
  }

  const handlePointerUp = () => {
    if (tool === 'pen') {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      // Resolve the final point list into a plain local variable rather
      // than reading it from inside a setActivePoints updater -- calling
      // onStrokeComplete (which triggers a setState in an ancestor
      // component) from within another component's state updater breaks
      // React's render-purity rules ("Cannot update a component while
      // rendering a different component").
      const finalPoints = activePoints
        ? [...activePoints, ...pendingPoints.current]
        : pendingPoints.current
      pendingPoints.current = []
      setActivePoints(null)

      if (finalPoints.length > 0) {
        onStrokeComplete(finalPoints)
      }
      return
    }

    if (tool === 'line' && lineDrag) {
      const dx = lineDrag.current.x - lineDrag.start.x
      const dy = lineDrag.current.y - lineDrag.start.y
      // A plain click (no meaningful drag) shouldn't create a zero-length
      // line that's invisible and impossible to grab afterward.
      if (Math.hypot(dx, dy) > 4) {
        onShapeCreate('line', lineDrag.start.x, lineDrag.start.y, dx, dy)
      }
      setLineDrag(null)
    }
  }

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full touch-none cursor-crosshair bg-white"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  )
}
