import type { RemoteCursor } from '../hooks/useCursors'

interface CursorOverlayProps {
  cursors: Record<string, RemoteCursor>
}

// Renders every other connected user's cursor on top of the canvas.
// pointer-events-none on the container means this layer never intercepts
// clicks/drags meant for the canvas underneath it.
export function CursorOverlay({ cursors }: CursorOverlayProps) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {Object.values(cursors).map((cursor) => (
        <div
          key={cursor.userId}
          className="absolute left-0 top-0 flex items-center gap-1.5 transition-transform duration-75 ease-out will-change-transform"
          style={{ transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)` }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="drop-shadow-sm">
            <path
              d="M2 1.5 L2 16.5 L6.2 12.7 L8.8 18 L11.3 16.8 L8.8 11.5 L14.5 11.5 Z"
              fill={cursor.color}
              stroke="white"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </svg>
          <span
            className="whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium text-white shadow-sm"
            style={{ backgroundColor: cursor.color }}
          >
            {cursor.name}
          </span>
        </div>
      ))}
    </div>
  )
}
