import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { generateBoardId, extractBoardId } from '@/features/rooms/utils/id'

// The landing page for the whole app: create a fresh board (mints an id
// and redirects -- that URL IS the shareable link, there's no separate
// "share" step for a new board) or join one you already have a code/link
// for. No auth wall, so "joining" just means navigating to that URL --
// see README for the guest-access tradeoffs that implies.
export function HomePage() {
  const navigate = useNavigate()
  const [joinValue, setJoinValue] = useState('')
  const [joinError, setJoinError] = useState(false)

  const handleCreate = () => {
    navigate(`/board/${generateBoardId()}`)
  }

  const handleJoin = (e: FormEvent) => {
    e.preventDefault()
    const boardId = extractBoardId(joinValue)
    if (!boardId) {
      setJoinError(true)
      return
    }
    navigate(`/board/${boardId}`)
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-gray-900">Collab Whiteboard</h1>
        <p className="mt-1 text-sm text-gray-500">
          A shared canvas that updates live. No account needed.
        </p>

        <button
          type="button"
          onClick={handleCreate}
          className="mt-6 w-full rounded-md bg-gray-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-gray-700"
        >
          Create a new board
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-gray-400">
          <div className="h-px flex-1 bg-gray-200" />
          or
          <div className="h-px flex-1 bg-gray-200" />
        </div>

        <form onSubmit={handleJoin} className="flex flex-col gap-2">
          <input
            type="text"
            value={joinValue}
            onChange={(e) => {
              setJoinValue(e.target.value)
              setJoinError(false)
            }}
            placeholder="Paste a board link or code"
            className={`w-full rounded-md border px-3 py-2 text-sm outline-none transition focus:border-gray-400 ${
              joinError ? 'border-red-400' : 'border-gray-200'
            }`}
          />
          {joinError && <p className="text-xs text-red-500">Enter a board link or code.</p>}
          <button
            type="submit"
            className="w-full rounded-md border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
          >
            Join board
          </button>
        </form>
      </div>
    </div>
  )
}
