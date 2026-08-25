import { useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { Shape } from '../types'

interface ShapeNodeProps {
  shape: Shape
  isEditing: boolean
  onStartEdit: (id: string) => void
  onCommitText: (id: string, text: string) => void
  onDragEnd: (id: string, x: number, y: number) => void
}

// Shapes render as plain SVG primitives (rect/ellipse/line) plus a
// <foreignObject> for the one HTML-needing case (an editable sticky
// note), all inside one shared <svg> layer (see ShapeLayer.tsx) rather
// than on the drawing <canvas>. That's the whole reason shapes are
// independently draggable and editable while strokes aren't: SVG
// elements are real DOM nodes with their own hit-testing and event
// targets, where canvas content is just pixels.
export function ShapeNode({ shape, isEditing, onStartEdit, onCommitText, onDragEnd }: ShapeNodeProps) {
  const [dragDelta, setDragDelta] = useState<{ dx: number; dy: number } | null>(null)
  const dragStart = useRef<{ x: number; y: number } | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Deliberately not using the `autoFocus` prop here: when a note is
  // created by the same click that's still mid-gesture (mousedown ->
  // React renders this textarea -> mouseup), focusing synchronously
  // during that mousedown gets reverted the instant mouseup completes --
  // the browser reasserts focus toward the original press target once
  // the native click sequence finishes. Deferring the focus() call to a
  // fresh task (after the click has fully finished dispatching) avoids
  // the race entirely.
  useEffect(() => {
    if (!isEditing) return
    const id = setTimeout(() => textareaRef.current?.focus(), 0)
    return () => clearTimeout(id)
  }, [isEditing])

  const x = shape.x + (dragDelta?.dx ?? 0)
  const y = shape.y + (dragDelta?.dy ?? 0)

  const handlePointerDown = (e: ReactPointerEvent) => {
    if (shape.type === 'text' && isEditing) return // let the click reach the textarea instead
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    dragStart.current = { x: e.clientX, y: e.clientY }
    setDragDelta({ dx: 0, dy: 0 })
  }

  const handlePointerMove = (e: ReactPointerEvent) => {
    if (!dragStart.current) return
    setDragDelta({ dx: e.clientX - dragStart.current.x, dy: e.clientY - dragStart.current.y })
  }

  const handlePointerUp = () => {
    if (dragStart.current && dragDelta && (dragDelta.dx !== 0 || dragDelta.dy !== 0)) {
      onDragEnd(shape.id, shape.x + dragDelta.dx, shape.y + dragDelta.dy)
    }
    dragStart.current = null
    setDragDelta(null)
  }

  const handleDoubleClick = (e: MouseEvent) => {
    if (shape.type === 'text') {
      e.stopPropagation()
      onStartEdit(shape.id)
    }
  }

  const dragHandlers = {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp,
    onDoubleClick: handleDoubleClick,
  }

  if (shape.type === 'rectangle') {
    return (
      <rect
        x={x}
        y={y}
        width={shape.width}
        height={shape.height}
        fill="none"
        stroke={shape.color}
        strokeWidth={2}
        style={{ pointerEvents: 'all', cursor: 'grab' }}
        {...dragHandlers}
      />
    )
  }

  if (shape.type === 'circle') {
    return (
      <ellipse
        cx={x + shape.width / 2}
        cy={y + shape.height / 2}
        rx={shape.width / 2}
        ry={shape.height / 2}
        fill="none"
        stroke={shape.color}
        strokeWidth={2}
        style={{ pointerEvents: 'all', cursor: 'grab' }}
        {...dragHandlers}
      />
    )
  }

  if (shape.type === 'line') {
    return (
      <line
        x1={x}
        y1={y}
        x2={x + shape.width}
        y2={y + shape.height}
        stroke={shape.color}
        strokeWidth={3}
        strokeLinecap="round"
        style={{ pointerEvents: 'stroke', cursor: 'grab' }}
        {...dragHandlers}
      />
    )
  }

  // text / sticky note
  return (
    <foreignObject x={x} y={y} width={shape.width} height={shape.height} style={{ overflow: 'visible' }}>
      <div
        className="h-full w-full overflow-hidden rounded shadow-md"
        style={{ backgroundColor: shape.color, pointerEvents: 'all', cursor: isEditing ? 'text' : 'grab' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        {isEditing ? (
          <textarea
            ref={textareaRef}
            defaultValue={shape.textContent ?? ''}
            className="h-full w-full resize-none border-none bg-transparent p-2 text-sm text-gray-900 outline-none"
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => onCommitText(shape.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur()
            }}
          />
        ) : (
          <div className="h-full w-full whitespace-pre-wrap break-words p-2 text-sm text-gray-900">
            {shape.textContent || <span className="text-gray-500">Double-click to edit</span>}
          </div>
        )}
      </div>
    </foreignObject>
  )
}
