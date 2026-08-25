import type { ShapeType } from './types'

// Shapes are placed with a fixed default size (click to place) rather
// than a click-drag-to-size gesture -- simpler interaction, and resizing
// after placement is out of scope for v1 (see README known limitations).
// Lines are the one exception: they're drawn start-to-end via drag,
// since a fixed-length line dropped at a point wouldn't be very useful.
export const DEFAULT_SIZE: Record<ShapeType, { width: number; height: number }> = {
  rectangle: { width: 160, height: 100 },
  circle: { width: 120, height: 120 },
  line: { width: 160, height: 0 },
  text: { width: 180, height: 120 },
}

export const STICKY_NOTE_COLOR = '#fef08a'
