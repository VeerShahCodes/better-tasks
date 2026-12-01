// Small motion helpers for the swipeable pages: a spring animation (so a slide
// keeps the speed of your flick and eases in naturally) and a live "where
// are we between tabs" value that the tab bars follow while you drag.

/**
 * Animate a value from `from` to `to` with a spring. `velocity` is in units
 * per second (e.g. px/s from the finger). Returns a function that stops it.
 */
export function spring(
  from: number,
  to: number,
  velocity: number,
  onUpdate: (v: number) => void,
  onDone?: () => void,
  { stiffness = 420, damping = 42 } = {},
): () => void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    onUpdate(to)
    onDone?.()
    return () => {}
  }
  let x = from
  let v = velocity
  let last = performance.now()
  let frame = 0
  const tick = (now: number) => {
    // Small fixed steps keep the spring stable even when a frame is late.
    let dt = Math.min(0.064, (now - last) / 1000)
    last = now
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240)
      const a = -stiffness * (x - to) - damping * v
      v += a * h
      x += v * h
      dt -= h
    }
    if (Math.abs(x - to) < 0.4 && Math.abs(v) < 8) {
      onUpdate(to)
      onDone?.()
      return
    }
    onUpdate(x)
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(frame)
}

/** Rubber-band resistance when dragging past the first or last tab. */
export const rubber = (d: number, size: number) => (d * size * 0.55) / (size + Math.abs(d) * 0.55)

// ---- Live pager position (e.g. 1.4 = 40% of the way from tab 1 to tab 2) ----
type Listener = (pos: number) => void
const listeners = new Set<Listener>()
let current = 0

export const pagerPos = {
  get: () => current,
  set(pos: number) {
    current = pos
    listeners.forEach((l) => l(pos))
  },
  subscribe(l: Listener) {
    listeners.add(l)
    return () => void listeners.delete(l)
  },
}

/** Set by the pager so tab bars can slide to a tab instead of jumping. */
export const pagerNav: { goTo: ((index: number) => void) | null } = { goTo: null }
