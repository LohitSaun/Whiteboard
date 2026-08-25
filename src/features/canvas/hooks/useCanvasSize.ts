import { useEffect, useRef, type RefObject } from 'react'

// Keeps a canvas element's backing-store resolution in sync with its CSS
// size and the display's devicePixelRatio, so strokes stay crisp on
// retina/high-DPI screens instead of being upscaled and blurry. Runs via
// ResizeObserver rather than a window resize listener so it also reacts
// to sidebar/toolbar layout changes, not just window resizes.
//
// `onResize` is called synchronously after every single resize, with no
// deduping by size. That's deliberate: setting canvas.width/height wipes
// the canvas bitmap and resets its transform as an unconditional side
// effect of the assignment -- it does this even when the observer fires
// again for what is numerically the same size (which browsers do, e.g.
// under viewport emulation/scaling). Deduping the callback by "did the
// size actually change" would leave a window where the bitmap was wiped
// but nothing was told to repaint it. Tying "wipe" and "repaint" to the
// exact same function call removes that window entirely.
export function useCanvasSize(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  onResize: () => void,
) {
  const onResizeRef = useRef(onResize)
  useEffect(() => {
    onResizeRef.current = onResize
  })

  useEffect(() => {
    const canvas = canvasRef.current
    const parent = canvas?.parentElement
    if (!canvas || !parent) return

    const resize = () => {
      const { width, height } = parent.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`

      const ctx = canvas.getContext('2d')
      // Scale the drawing context so all drawing code can keep working in
      // CSS pixels; the DPR upscale is transparent to callers.
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)

      onResizeRef.current()
    }

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [canvasRef])
}
