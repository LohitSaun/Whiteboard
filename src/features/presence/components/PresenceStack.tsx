import type { PresentUser } from '../hooks/usePresenceList'

interface PresenceStackProps {
  users: PresentUser[]
  selfId: string
}

const MAX_VISIBLE = 5

function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}

// A stack of overlapping avatar circles, one per person currently viewing
// this board -- updates live as people join/leave via usePresenceList.
// "You" is pinned first in the list so it doesn't jump around as other
// people join/leave, matching how most collaborative apps anchor the
// viewer's own avatar.
export function PresenceStack({ users, selfId }: PresenceStackProps) {
  const ordered = [...users].sort((a, b) => (a.id === selfId ? -1 : b.id === selfId ? 1 : 0))
  const visible = ordered.slice(0, MAX_VISIBLE)
  const overflow = ordered.length - visible.length

  if (users.length === 0) return null

  return (
    <div className="flex items-center -space-x-2">
      {visible.map((user) => (
        <div
          key={user.id}
          title={user.id === selfId ? `${user.name} (you)` : user.name}
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-semibold text-white shadow-sm"
          style={{ backgroundColor: user.color }}
        >
          {initials(user.name)}
        </div>
      ))}
      {overflow > 0 && (
        <div
          title={`${overflow} more`}
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-gray-400 text-[10px] font-semibold text-white shadow-sm"
        >
          +{overflow}
        </div>
      )}
    </div>
  )
}
