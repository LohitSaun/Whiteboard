import type { Shape } from '../types'
import { ShapeNode } from './ShapeNode'

interface ShapeLayerProps {
  shapes: Record<string, Shape>
  editingId: string | null
  onStartEdit: (id: string) => void
  onCommitText: (id: string, text: string) => void
  onDragEnd: (id: string, x: number, y: number) => void
}

// pointer-events: none on the <svg> root means clicks on empty space
// fall through to the drawing canvas underneath (so the active tool still
// works there); pointer-events: all set on each individual shape element
// overrides that just for the shape itself, so shapes stay draggable
// without needing a dedicated "select" tool -- clicking a shape always
// grabs it, clicking empty canvas always does whatever the active tool does.
export function ShapeLayer({ shapes, editingId, onStartEdit, onCommitText, onDragEnd }: ShapeLayerProps) {
  return (
    <svg className="absolute inset-0 h-full w-full" style={{ pointerEvents: 'none' }}>
      {Object.values(shapes).map((shape) => (
        <ShapeNode
          key={shape.id}
          shape={shape}
          isEditing={editingId === shape.id}
          onStartEdit={onStartEdit}
          onCommitText={onCommitText}
          onDragEnd={onDragEnd}
        />
      ))}
    </svg>
  )
}
