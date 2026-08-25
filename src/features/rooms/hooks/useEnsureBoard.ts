import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

// Boards are created implicitly: whoever opens a board URL first calls
// this, which upserts a row for that id. `id` is the primary key, so if
// two tabs open the same brand-new board URL at once, both upserts just
// resolve to the same row -- no "create" race to coordinate.
export function useEnsureBoard(boardId: string) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    setReady(false)

    supabase
      .from('boards')
      .upsert({ id: boardId }, { onConflict: 'id', ignoreDuplicates: true })
      .then(({ error }) => {
        if (cancelled) return
        if (error) console.error('Failed to ensure board exists', error)
        setReady(true)
      })

    return () => {
      cancelled = true
    }
  }, [boardId])

  return ready
}
