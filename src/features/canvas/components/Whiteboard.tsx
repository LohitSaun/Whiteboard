import { useEffect, useState, type PointerEvent } from 'react'
import { getIdentity } from '@/lib/identity'
import { useCursors } from '@/features/presence/hooks/useCursors'
import { CursorOverlay } from '@/features/presence/components/CursorOverlay'
import { usePresenceList } from '@/features/presence/hooks/usePresenceList'
import { PresenceStack } from '@/features/presence/components/PresenceStack'
import { useShapes } from '@/features/shapes/hooks/useShapes'
import { ShapeLayer } from '@/features/shapes/components/ShapeLayer'
import { STICKY_NOTE_COLOR } from '@/features/shapes/constants'
import type { Shape, ShapeType } from '@/features/shapes/types'
import { useUndoRedo } from '@/features/history/hooks/useUndoRedo'
import { UndoRedoButtons } from '@/features/history/components/UndoRedoButtons'
import { ShareButton } from '@/features/rooms/components/ShareButton'
import { useStrokes } from '../hooks/useStrokes'
import { CanvasBoard } from './CanvasBoard'
import { ConnectionBadge } from './ConnectionBadge'
import { Toolbar } from './Toolbar'
import { STROKE_COLORS, STROKE_SIZES } from '../constants'
import type { Point, Tool } from '../types'

interface WhiteboardProps {
  boardId: string
}

export function Whiteboard({ boardId }: WhiteboardProps) {
  const identity = getIdentity()
  const { strokes, addStroke, deleteStroke, status } = useStrokes(boardId)
  const { shapes, createShape, updateShape, deleteShape } = useShapes(boardId)
  const { cursors, sendCursor, sendLeave } = useCursors(boardId, identity)
  const presentUsers = usePresenceList(boardId, identity)
  const { push: pushCommand, undo, redo, canUndo, canRedo } = useUndoRedo()
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState(STROKE_COLORS[0])
  const [size, setSize] = useState(STROKE_SIZES[1])
  const [editingShapeId, setEditingShapeId] = useState<string | null>(null)

  const handleStrokeComplete = (points: Point[]) => {
    const stroke = {
      id: crypto.randomUUID(),
      boardId,
      points,
      color,
      size,
      createdBy: identity.id,
      createdAt: new Date().toISOString(),
    }
    addStroke(stroke)
    pushCommand({
      undo: () => deleteStroke(stroke.id),
      redo: () => addStroke(stroke),
    })
  }

  const handleShapeCreate = (type: ShapeType, x: number, y: number, width: number, height: number) => {
    const id = crypto.randomUUID()
    const shape: Shape = {
      id,
      boardId,
      type,
      x,
      y,
      width,
      height,
      rotation: 0,
      color: type === 'text' ? STICKY_NOTE_COLOR : color,
      textContent: type === 'text' ? '' : null,
      createdBy: identity.id,
      updatedBy: identity.id,
      updatedAt: new Date().toISOString(),
    }
    createShape(shape)
    pushCommand({
      undo: () => deleteShape(shape.id),
      redo: () => createShape(shape),
    })
    // A freshly placed sticky note should be immediately typeable rather
    // than requiring a second double-click to open it for editing.
    if (type === 'text') setEditingShapeId(id)
  }

  const handleShapeDragEnd = (id: string, x: number, y: number) => {
    const before = shapes[id]
    if (!before) return
    const beforePos = { x: before.x, y: before.y }
    const afterPos = { x, y }
    updateShape(id, afterPos, identity.id)
    pushCommand({
      undo: () => updateShape(id, beforePos, identity.id),
      redo: () => updateShape(id, afterPos, identity.id),
    })
  }

  const handleCommitText = (id: string, text: string) => {
    setEditingShapeId(null)
    const before = shapes[id]
    const beforeText = before?.textContent ?? ''
    if (beforeText === text) return // nothing actually changed, don't clutter the undo stack
    updateShape(id, { textContent: text }, identity.id)
    pushCommand({
      undo: () => updateShape(id, { textContent: beforeText }, identity.id),
      redo: () => updateShape(id, { textContent: text }, identity.id),
    })
  }

  // Cursor tracking lives on this wrapper div, not on CanvasBoard's own
  // <canvas> -- they share the exact same box (canvas is absolutely
  // positioned to fill it), so a move anywhere over the canvas still
  // bubbles up here. Keeping it here (rather than threading another
  // pointermove handler through CanvasBoard) keeps CanvasBoard focused on
  // drawing and this component focused on "everything about this board".
  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    sendCursor(e.clientX - rect.left, e.clientY - rect.top)
  }

  // While a sticky note is being edited, the first click *anywhere else*
  // should just exit editing (committing the text via the textarea's own
  // blur handler), not simultaneously perform whatever the active tool
  // does. Without this, clicking away with e.g. the text tool still
  // selected would both blur AND place a brand new note on the same
  // click. This runs in the capture phase so it sees the event before
  // CanvasBoard's or any shape's own pointerdown handler does, and
  // stopping propagation here prevents them from firing for this click at
  // all -- a second click is needed to actually perform an action.
  // Clicking the textarea itself (repositioning the cursor mid-edit) is
  // explicitly excluded so normal text editing isn't disrupted.
  const handlePointerDownCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (!editingShapeId) return
    if ((e.target as HTMLElement).tagName === 'TEXTAREA') return
    ;(document.activeElement as HTMLElement | null)?.blur()
    e.stopPropagation()
  }

  // Keyboard shortcuts for undo/redo. Ctrl+Z / Cmd+Z to undo,
  // Ctrl/Cmd+Shift+Z or Ctrl+Y to redo. Deliberately ignored while a
  // sticky note's textarea (or any input) has focus, so the browser's
  // own native text-field undo isn't hijacked mid-typing.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey
      if (!isMod) return
      const isUndo = e.key.toLowerCase() === 'z' && !e.shiftKey
      const isRedo = (e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y'
      if (!isUndo && !isRedo) return

      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return

      e.preventDefault()
      if (isRedo) redo()
      else undo()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [undo, redo])

  return (
    <div className="flex h-full w-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <Toolbar
            tool={tool}
            onToolChange={setTool}
            color={color}
            onColorChange={setColor}
            size={size}
            onSizeChange={setSize}
          />
          <div className="mx-1 h-6 w-px bg-gray-200" />
          <UndoRedoButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
        </div>
        <div className="flex items-center gap-3">
          <PresenceStack users={presentUsers} selfId={identity.id} />
          <span className="hidden text-xs text-gray-400 sm:inline">
            Board <span className="font-mono text-gray-600">{boardId}</span>
          </span>
          <ConnectionBadge status={status} />
          <ShareButton />
        </div>
      </header>
      <div
        className="relative flex-1 overflow-hidden"
        onPointerMove={handlePointerMove}
        onPointerLeave={sendLeave}
        onPointerDownCapture={handlePointerDownCapture}
      >
        <CanvasBoard
          strokes={strokes}
          tool={tool}
          color={color}
          size={size}
          onStrokeComplete={handleStrokeComplete}
          onShapeCreate={handleShapeCreate}
        />
        <ShapeLayer
          shapes={shapes}
          editingId={editingShapeId}
          onStartEdit={setEditingShapeId}
          onCommitText={handleCommitText}
          onDragEnd={handleShapeDragEnd}
        />
        <CursorOverlay cursors={cursors} />
      </div>
    </div>
  )
}
