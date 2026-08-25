import { useParams } from 'react-router-dom'
import { Whiteboard } from '@/features/canvas/components/Whiteboard'
import { useEnsureBoard } from '@/features/rooms/hooks/useEnsureBoard'

export function BoardPage() {
  const { boardId } = useParams<{ boardId: string }>()
  const ready = useEnsureBoard(boardId ?? '')

  if (!boardId) return null

  if (!ready) {
    return (
      <div className="flex h-full w-full items-center justify-center text-sm text-gray-400">
        Loading board…
      </div>
    )
  }

  return <Whiteboard boardId={boardId} />
}
