interface ConnectionBadgeProps {
  status: 'connecting' | 'connected' | 'disconnected'
}

const CONFIG = {
  connected: { label: 'Live', dot: 'bg-emerald-500' },
  connecting: { label: 'Connecting…', dot: 'bg-amber-500' },
  disconnected: { label: 'Reconnecting…', dot: 'bg-red-500' },
} as const

export function ConnectionBadge({ status }: ConnectionBadgeProps) {
  const { label, dot } = CONFIG[status]
  return (
    <div className="flex items-center gap-1.5 text-xs text-gray-500">
      <span className={`h-2 w-2 rounded-full ${dot} ${status !== 'connected' ? 'animate-pulse' : ''}`} />
      {label}
    </div>
  )
}
