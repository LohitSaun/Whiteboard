import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Identity } from '@/lib/identity'

export interface PresentUser {
  id: string
  name: string
  color: string
}

interface PresenceMeta {
  name: string
  color: string
}

/**
 * Tracks who is currently viewing a board, using Supabase's Presence
 * feature rather than Broadcast (used for cursors) or Postgres (used for
 * strokes/shapes) -- Presence is purpose-built for exactly this "who is
 * here right now" problem: the realtime server itself maintains the
 * membership list per channel and automatically fires a leave event when
 * a client's websocket disconnects (tab closed, network dropped, browser
 * crashed), with no heartbeat or stale-timeout logic to write ourselves.
 * That's a meaningfully different guarantee than the cursor layer's
 * explicit-leave-plus-timeout approach (see useCursors.ts) -- Presence
 * leaves are server-detected from the socket itself, not client-reported.
 */
export function usePresenceList(boardId: string, identity: Identity) {
  const [users, setUsers] = useState<PresentUser[]>([])

  useEffect(() => {
    const channel = supabase.channel(`board-presence:${boardId}`, {
      config: { presence: { key: identity.id } },
    })

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceMeta>()
        // presenceState groups metadata by key (one entry per tracked
        // client); a client could theoretically have multiple metas if it
        // called track() more than once, so just take the latest.
        const list = Object.entries(state).map(([id, metas]) => {
          const meta = metas[metas.length - 1]
          return { id, name: meta.name, color: meta.color }
        })
        setUsers(list)
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ name: identity.name, color: identity.color })
        }
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [boardId, identity])

  return users
}
