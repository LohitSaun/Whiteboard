import getStroke from 'perfect-freehand'
import type { Point } from '../types'

const BASE_OPTIONS = {
  thinning: 0.6,
  smoothing: 0.5,
  streamline: 0.5,
}

// perfect-freehand doesn't draw anything itself -- it takes raw input
// points and returns the outline polygon of a tapered "ink" stroke
// (pressure-sensitive width, simulated in/out taper at the ends). We fill
// that polygon on the canvas, which is what gives strokes their natural
// look instead of a uniform-width polyline.
function getStrokeOutline(points: Point[], size: number): number[][] {
  return getStroke(
    points.map((p) => [p.x, p.y, p.pressure ?? 0.5]),
    { ...BASE_OPTIONS, size },
  )
}

export function drawStroke(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  size: number,
) {
  if (points.length === 0) return

  // A single tap (pointerdown immediately followed by pointerup) produces
  // one point, which has no outline -- draw it as a dot instead so a
  // click still leaves a mark, matching what users expect from a pen.
  if (points.length === 1) {
    const [p] = points
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(p.x, p.y, size / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  const outline = getStrokeOutline(points, size)
  if (outline.length === 0) return

  ctx.fillStyle = color
  ctx.beginPath()
  const [firstX, firstY] = outline[0]
  ctx.moveTo(firstX, firstY)
  for (let i = 1; i < outline.length; i++) {
    const [x, y] = outline[i]
    ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
}
