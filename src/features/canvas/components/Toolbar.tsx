import type { ReactNode } from 'react'
import { STROKE_COLORS, STROKE_SIZES, TOOLS } from '../constants'
import type { Tool } from '../types'

interface ToolbarProps {
  tool: Tool
  onToolChange: (tool: Tool) => void
  color: string
  onColorChange: (color: string) => void
  size: number
  onSizeChange: (size: number) => void
}

const TOOL_ICONS: Record<Tool, ReactNode> = {
  pen: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path
        d="M11 1.5 L14.5 5 L5 14.5 L1.5 14.5 L1.5 11 Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  ),
  rectangle: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect x="2" y="3.5" width="12" height="9" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  ),
  circle: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  ),
  line: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M2 14 L14 2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  text: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect x="2" y="3" width="12" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 6.5 H11 M5 9 H9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  ),
}

export function Toolbar({ tool, onToolChange, color, onColorChange, size, onSizeChange }: ToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        {TOOLS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            title={label}
            onClick={() => onToolChange(id)}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition ${
              tool === id ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {TOOL_ICONS[id]}
          </button>
        ))}
      </div>

      <div className="mx-1 h-6 w-px bg-gray-200" />

      {STROKE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Color ${c}`}
          onClick={() => onColorChange(c)}
          className={`h-6 w-6 shrink-0 rounded-full border-2 transition ${
            color === c ? 'border-gray-900' : 'border-transparent'
          }`}
          style={{ backgroundColor: c }}
        />
      ))}
      <div className="mx-1 h-6 w-px bg-gray-200" />
      {STROKE_SIZES.map((s) => (
        <button
          key={s}
          type="button"
          aria-label={`Stroke size ${s}`}
          onClick={() => onSizeChange(s)}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition ${
            size === s ? 'bg-gray-200' : 'hover:bg-gray-100'
          }`}
        >
          <span
            className="rounded-full bg-gray-900"
            style={{ width: s + 3, height: s + 3 }}
          />
        </button>
      ))}
    </div>
  )
}
