import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Identity } from '@/lib/identity'

export interface RemoteCursor {
  userId: string
  name: string
  color: string
  x: number
  y: number
  updatedAt: number
}

const MOVE_EVENT = 'cursor-move'
const LEAVE_EVENT = 'cursor-leave'

// Caps outgoing cursor broadcasts to ~25/sec -- fast enough to read as
// continuous motion, far below what would flood the channel or the
// client-wide eventsPerSecond cap set in lib/supabase.ts. Unlike stroke
// drawing (which batches into an animation frame to preserve every point
// for path accuracy), cursors only need to look smooth, not be geometrically
// exact -- so a plain time-based throttle that drops intermediate
// positions is the simpler, sufficient tool here.
const SEND_INTERVAL_MS = 40

// If a cursor hasn't sent an update in this long -- tab crashed, laptop
// slept mid-hover, network died without a clean disconnect -- stop
// rendering it instead of leaving it stuck on screen forever. The
// explicit LEAVE_EVENT (sent on pointerleave and on unmount) handles the
// common case instantly; this timeout is just the fallback for the
// uncommon one.
const STALE_TIMEOUT_MS = 8000

/**
 * Broadcasts this client's cursor position to everyone else on the same
 * board, and tracks everyone else's.
 *
 * Deliberately uses Supabase Broadcast, not Postgres -- cursor positions
 * are high-frequency (dozens of updates/sec while a user moves the mouse)
 * and worthless the instant a newer one arrives. Writing that to Postgres
 * would mean dozens of DB rows/sec per active user for data nobody ever
 * needs to have persisted; Broadcast is a pure pub/sub message with no
 * database write at all, which is the correct trade for ephemeral state.
 * Contrast with useStrokes, where Postgres Changes is exactly right
 * because that state DOES need to persist.
 */
export function useCursors(boardId: string, identity: Identity) {
  const [cursors, setCursors] = useState<Record<string, RemoteCursor>>({})
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const lastSentAtRef = useRef(0)

  useEffect(() => {
    setCursors({})

    // self: false means our own broadcasts never echo back to us -- no
    // "is this my own cursor" filtering needed on receipt.
    const channel = supabase.channel(`board-cursors:${boardId}`, {
      config: { broadcast: { self: false, ack: false } },
    })

    channel
      .on('broadcast', { event: MOVE_EVENT }, ({ payload }) => {
        const cursor = payload as RemoteCursor
        setCursors((prev) => ({ ...prev, [cursor.userId]: cursor }))
      })
      .on('broadcast', { event: LEAVE_EVENT }, ({ payload }) => {
        const { userId } = payload as { userId: string }
        setCursors((prev) => {
          if (!(userId in prev)) return prev
          const next = { ...prev }
          delete next[userId]
          return next
        })
      })
      .subscribe()

    channelRef.current = channel

    const pruneInterval = setInterval(() => {
      const cutoff = Date.now() - STALE_TIMEOUT_MS
      setCursors((prev) => {
        const next = Object.fromEntries(
          Object.entries(prev).filter(([, cursor]) => cursor.updatedAt >= cutoff),
        )
        return Object.keys(next).length === Object.keys(prev).length ? prev : next
      })
    }, STALE_TIMEOUT_MS / 2)

    return () => {
      clearInterval(pruneInterval)
      channel
        .send({ type: 'broadcast', event: LEAVE_EVENT, payload: { userId: identity.id } })
        .catch(() => {})
      supabase.removeChannel(channel)
      channelRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- identity is a stable module-level singleton
  }, [boardId])

  const sendCursor = useCallback(
    (x: number, y: number) => {
      const now = performance.now()
      if (now - lastSentAtRef.current < SEND_INTERVAL_MS) return
      lastSentAtRef.current = now

      channelRef.current
        ?.send({
          type: 'broadcast',
          event: MOVE_EVENT,
          payload: {
            userId: identity.id,
            name: identity.name,
            color: identity.color,
            x,
            y,
            updatedAt: Date.now(),
          } satisfies RemoteCursor,
        })
        .catch(() => {})
    },
    [identity],
  )

  const sendLeave = useCallback(() => {
    channelRef.current
      ?.send({ type: 'broadcast', event: LEAVE_EVENT, payload: { userId: identity.id } })
      .catch(() => {})
  }, [identity.id])

  return { cursors, sendCursor, sendLeave }
}
