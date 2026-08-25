import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Stroke } from '../types'

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected'

interface StrokeRow {
  id: string
  board_id: string
  points: [number, number, number][]
  color: string
  size: number
  created_by: string
  created_at: string
}

function rowToStroke(row: StrokeRow): Stroke {
  return {
    id: row.id,
    boardId: row.board_id,
    points: row.points.map(([x, y, pressure]) => ({ x, y, pressure })),
    color: row.color,
    size: row.size,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }
}

/**
 * Loads and live-syncs the strokes for one board.
 *
 * Sync strategy: strokes are append-only (drawing creates a new row, we
 * never edit or delete one), which sidesteps the classic "two people edit
 * the same object" conflict entirely for this feature -- there's nothing
 * to merge, two concurrent strokes are just two independent rows. That
 * tradeoff is intentional and documented in the README; shapes (added
 * later) DO get mutated in place and use last-write-wins instead.
 *
 * Because strokes are append-only, "sync" reduces to: keep a de-duplicated
 * set of all rows this client knows about. That single guarantee is what
 * makes optimistic updates, realtime INSERT events, and reconnect resync
 * all composable without special-casing each other -- they're just three
 * different sources feeding the same merge-by-id function.
 */
export function useStrokes(boardId: string) {
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const strokesRef = useRef<Map<string, Stroke>>(new Map())

  const mergeStrokes = useCallback((incoming: Stroke[]) => {
    if (incoming.length === 0) return
    for (const stroke of incoming) {
      strokesRef.current.set(stroke.id, stroke)
    }
    setStrokes(
      Array.from(strokesRef.current.values()).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      ),
    )
  }, [])

  const removeStrokeLocally = useCallback((id: string) => {
    if (!strokesRef.current.has(id)) return
    strokesRef.current.delete(id)
    setStrokes(Array.from(strokesRef.current.values()))
  }, [])

  const resync = useCallback(async () => {
    const { data, error } = await supabase
      .from('strokes')
      .select('*')
      .eq('board_id', boardId)
      .order('created_at', { ascending: true })

    if (error) {
      console.error('Failed to load strokes', error)
      return
    }
    mergeStrokes((data as StrokeRow[]).map(rowToStroke))
  }, [boardId, mergeStrokes])

  useEffect(() => {
    strokesRef.current = new Map()
    setStrokes([])
    let cancelled = false

    const channel = supabase
      .channel(`board-strokes:${boardId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'strokes',
          filter: `board_id=eq.${boardId}`,
        },
        (payload) => {
          if (cancelled) return
          mergeStrokes([rowToStroke(payload.new as StrokeRow)])
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'strokes',
          filter: `board_id=eq.${boardId}`,
        },
        (payload) => {
          if (cancelled) return
          // DELETE payloads only carry the primary key by default (see
          // supabase/schema.sql), which is all removeStrokeLocally needs.
          removeStrokeLocally((payload.old as { id: string }).id)
        },
      )
      .subscribe((subStatus) => {
        if (cancelled) return

        // 'SUBSCRIBED' fires on the initial subscribe AND every time the
        // realtime client automatically rejoins this channel after the
        // underlying websocket drops and reconnects. Re-running a full
        // resync() on every (re)subscribe -- not just the first one -- is
        // what makes reconnect recovery "free": any INSERTs broadcast
        // while we were offline get picked up by the resync's SELECT
        // instead of needing separate gap-detection logic.
        if (subStatus === 'SUBSCRIBED') {
          setStatus('connected')
          resync()
        } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT') {
          setStatus('disconnected')
        } else if (subStatus === 'CLOSED') {
          setStatus('disconnected')
        }
      })

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [boardId, mergeStrokes, removeStrokeLocally, resync])

  const addStroke = useCallback(
    async (stroke: Stroke) => {
      // Optimistic update: draw locally immediately, before the network
      // round trip. When our own INSERT echoes back over the realtime
      // channel (or gets picked up by a resync), mergeStrokes dedupes by
      // id and just overwrites the row with itself -- a harmless no-op.
      mergeStrokes([stroke])

      const { error } = await supabase.from('strokes').insert({
        id: stroke.id,
        board_id: stroke.boardId,
        points: stroke.points.map((p) => [p.x, p.y, p.pressure ?? 0.5]),
        color: stroke.color,
        size: stroke.size,
        created_by: stroke.createdBy,
      })

      if (error) {
        // Reconcile the optimistic update: the write failed, so roll the
        // local stroke back out rather than leaving a stroke on screen
        // that doesn't actually exist anywhere else.
        console.error('Failed to persist stroke, rolling back', error)
        strokesRef.current.delete(stroke.id)
        setStrokes(Array.from(strokesRef.current.values()))
      }
    },
    [mergeStrokes],
  )

  const deleteStroke = useCallback(
    async (id: string) => {
      // Used by undo ("undo drawing this stroke") -- optimistic removal
      // first, same reasoning as addStroke, then the actual delete. If it
      // fails, put the stroke back rather than leaving it removed locally
      // while it still exists in Postgres for everyone else.
      const previous = strokesRef.current.get(id)
      removeStrokeLocally(id)

      const { error } = await supabase.from('strokes').delete().eq('id', id)

      if (error) {
        console.error('Failed to delete stroke, restoring', error)
        if (previous) mergeStrokes([previous])
      }
    },
    [mergeStrokes, removeStrokeLocally],
  )

  return { strokes, addStroke, deleteStroke, status }
}
