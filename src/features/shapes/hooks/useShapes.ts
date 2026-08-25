import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Shape, ShapeType } from '../types'

interface ShapeRow {
  id: string
  board_id: string
  type: ShapeType
  x: number
  y: number
  width: number
  height: number
  rotation: number
  color: string
  text_content: string | null
  created_by: string
  updated_by: string
  updated_at: string
}

function rowToShape(row: ShapeRow): Shape {
  return {
    id: row.id,
    boardId: row.board_id,
    type: row.type,
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    rotation: row.rotation,
    color: row.color,
    textContent: row.text_content,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  }
}

/**
 * Loads and live-syncs the shapes (rectangle/circle/line/sticky text) for
 * one board.
 *
 * Unlike strokes (useStrokes.ts, append-only, no conflicts possible),
 * shapes ARE mutated in place -- dragging one updates its x/y, editing a
 * sticky note updates its text_content. That means two people CAN act on
 * the same shape at once, and this hook resolves that with plain
 * **last-write-wins**: every UPDATE stamps `updated_at`, and a client
 * simply overwrites its local copy of a shape with whatever row a
 * postgres_changes event (INSERT or UPDATE) delivers. There's no merge --
 * if two drags race, whichever write reaches Postgres last is what every
 * client ends up seeing, and the loser's intermediate position is gone
 * with no trace. That's a deliberate simplification (see README), not an
 * oversight: a real merge strategy (locking, CRDT position merging) is
 * out of scope for a portfolio project.
 */
export function useShapes(boardId: string) {
  const [shapes, setShapes] = useState<Record<string, Shape>>({})
  const shapesRef = useRef<Record<string, Shape>>({})

  const applyShapes = useCallback((incoming: Shape[]) => {
    if (incoming.length === 0) return
    const next = { ...shapesRef.current }
    for (const shape of incoming) {
      next[shape.id] = shape
    }
    shapesRef.current = next
    setShapes(next)
  }, [])

  const removeShapeLocally = useCallback((id: string) => {
    if (!(id in shapesRef.current)) return
    const next = { ...shapesRef.current }
    delete next[id]
    shapesRef.current = next
    setShapes(next)
  }, [])

  const resync = useCallback(async () => {
    const { data, error } = await supabase.from('shapes').select('*').eq('board_id', boardId)

    if (error) {
      console.error('Failed to load shapes', error)
      return
    }
    applyShapes((data as ShapeRow[]).map(rowToShape))
  }, [boardId, applyShapes])

  useEffect(() => {
    shapesRef.current = {}
    setShapes({})

    let cancelled = false

    const channel = supabase
      .channel(`board-shapes:${boardId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'shapes', filter: `board_id=eq.${boardId}` },
        (payload) => {
          if (cancelled) return
          applyShapes([rowToShape(payload.new as ShapeRow)])
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'shapes', filter: `board_id=eq.${boardId}` },
        (payload) => {
          if (cancelled) return
          // This is the entire conflict-resolution strategy: whatever
          // row Postgres says is current just replaces our local copy.
          applyShapes([rowToShape(payload.new as ShapeRow)])
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'shapes', filter: `board_id=eq.${boardId}` },
        (payload) => {
          if (cancelled) return
          removeShapeLocally((payload.old as { id: string }).id)
        },
      )
      .subscribe((status) => {
        if (cancelled) return
        // Same reconnect-recovery pattern as useStrokes: resync on every
        // (re)subscribe, not just the first, so a client that missed
        // events while offline self-heals via the SELECT instead of
        // needing separate gap-detection logic.
        if (status === 'SUBSCRIBED') resync()
      })

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [boardId, applyShapes, removeShapeLocally, resync])

  const createShape = useCallback(
    async (shape: Shape) => {
      applyShapes([shape])

      const { error } = await supabase.from('shapes').insert({
        id: shape.id,
        board_id: shape.boardId,
        type: shape.type,
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.height,
        rotation: shape.rotation,
        color: shape.color,
        text_content: shape.textContent,
        created_by: shape.createdBy,
        updated_by: shape.updatedBy,
      })

      if (error) {
        console.error('Failed to persist shape, rolling back', error)
        const next = { ...shapesRef.current }
        delete next[shape.id]
        shapesRef.current = next
        setShapes(next)
      }
    },
    [applyShapes],
  )

  const updateShape = useCallback(
    async (id: string, patch: Partial<Shape>, updatedBy: string) => {
      const current = shapesRef.current[id]
      if (!current) return
      const optimistic: Shape = { ...current, ...patch, updatedBy, updatedAt: new Date().toISOString() }
      applyShapes([optimistic])

      const { error } = await supabase
        .from('shapes')
        .update({
          ...(patch.x !== undefined && { x: patch.x }),
          ...(patch.y !== undefined && { y: patch.y }),
          ...(patch.width !== undefined && { width: patch.width }),
          ...(patch.height !== undefined && { height: patch.height }),
          ...(patch.textContent !== undefined && { text_content: patch.textContent }),
          updated_by: updatedBy,
        })
        .eq('id', id)

      if (error) {
        console.error('Failed to persist shape update', error)
        // No rollback here, unlike createShape/addStroke: the shape
        // already exists for everyone, so reverting only this client's
        // local copy would just make it disagree with the (unreachable)
        // last-known-good state. Next successful resync/update reconciles it.
      }
    },
    [applyShapes],
  )

  const deleteShape = useCallback(
    async (id: string) => {
      // Used by undo ("undo placing this shape"). Optimistic removal
      // first; restore locally if the delete fails.
      const previous = shapesRef.current[id]
      removeShapeLocally(id)

      const { error } = await supabase.from('shapes').delete().eq('id', id)

      if (error) {
        console.error('Failed to delete shape, restoring', error)
        if (previous) applyShapes([previous])
      }
    },
    [applyShapes, removeShapeLocally],
  )

  return { shapes, createShape, updateShape, deleteShape }
}
