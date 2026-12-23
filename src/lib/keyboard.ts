/** How much shorter the screen gets, at least, when the phone's keyboard comes up (not a bar of suggestions). */
const KEYBOARD_MIN = 120
/** How near its whole height the screen is again once the keyboard is down. */
const DOWN_WITHIN = 60

/**
 * Tells when the phone's keyboard goes down, from the heights the screen takes one after the other: it was up (the
 * screen much shorter than at its tallest) and the screen is whole again. Turning the phone (another width) starts over.
 */
export function keyboardWatch(width: number, height: number) {
  let across = width
  let tallest = height
  let up = false
  /** The screen's new size; true when it says the keyboard has just gone down. */
  return (nextWidth: number, nextHeight: number): boolean => {
    if (Math.abs(nextWidth - across) > 1) {
      across = nextWidth
      tallest = nextHeight
      up = false
      return false
    }
    tallest = Math.max(tallest, nextHeight)
    if (!up) {
      up = tallest - nextHeight >= KEYBOARD_MIN
      return false
    }
    if (tallest - nextHeight > DOWN_WITHIN) return false
    up = false
    return true
  }
}

const listeners = new Set<() => void>()
let watching = false

/** Runs `listener` each time the phone's keyboard goes down; returns how to stop. */
export function onKeyboardDown(listener: () => void): () => void {
  startKeyboardWatch()
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Starts following the screen's height: called as the app opens, with the keyboard down. */
export function startKeyboardWatch(): void {
  if (watching || typeof window === 'undefined') return
  watching = true
  const viewport = window.visualViewport
  // Zoomed in, what is seen is shorter without any keyboard: the zoom is undone from the sizes.
  const size = (): [number, number] => (viewport ? [viewport.width * viewport.scale, viewport.height * viewport.scale] : [window.innerWidth, window.innerHeight])
  const step = keyboardWatch(...size())
  const resized = () => {
    if (step(...size())) for (const listener of [...listeners]) listener()
  }
  ;(viewport ?? window).addEventListener('resize', resized)
}
