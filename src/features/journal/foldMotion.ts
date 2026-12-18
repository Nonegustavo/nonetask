import { useLayoutEffect, useRef, type RefObject } from 'react'

/** How long an opened bullet waits for its lines to be drawn before it gives up animating. */
const WAIT_MS = 1200
const DURATION = 200
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const LINES = '[data-entry-id]'

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** A line shrinking to nothing (folding) or growing from nothing (opening). */
function heightFrames(element: HTMLElement, closing: boolean): Keyframe[] {
  const height = `${element.getBoundingClientRect().height}px`
  const full = { height, minHeight: height, opacity: 1 }
  const none = { height: '0px', minHeight: '0px', opacity: 0 }
  return closing ? [full, none] : [none, full]
}

/**
 * Folding and opening a bullet slide its lines shut and open instead of making them jump away: folding
 * shrinks the lines under it and only then puts them away, opening grows the lines that come back.
 * The lines below move with them. The fold itself is saved at once once the lines have shrunk.
 */
export function useFoldMotion(list: RefObject<HTMLElement | null>) {
  const opening = useRef<{ at: number; shown: Set<string> }>(undefined)

  useLayoutEffect(() => {
    const pending = opening.current
    const root = list.current
    if (!pending || !root) return
    if (performance.now() - pending.at > WAIT_MS) {
      opening.current = undefined
      return
    }
    const fresh = [...root.querySelectorAll<HTMLElement>(LINES)].filter(
      (element) => !pending.shown.has(element.getAttribute('data-entry-id') ?? ''),
    )
    // Nothing new yet: the page hasn't been drawn opened (it is still being saved).
    if (fresh.length === 0) return
    opening.current = undefined
    if (still()) return
    for (const element of fresh) {
      if (!element.animate) continue
      const overflow = element.style.overflow
      element.style.overflow = 'hidden'
      const motion = element.animate(heightFrames(element, false), { duration: DURATION, easing: EASING })
      const done = () => {
        element.style.overflow = overflow
      }
      motion.onfinish = done
      motion.oncancel = done
    }
  })

  return {
    /** Shrink the lines with these ids, then `commit` (which puts them away). */
    fold(ids: string[], commit: () => void) {
      const root = list.current
      const elements = root
        ? ids.flatMap((id) => {
            const element = root.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(id)}"]`)
            return element ? [element] : []
          })
        : []
      if (elements.length === 0 || still() || !elements[0].animate) return commit()
      const motions = elements.map((element) => {
        element.style.overflow = 'hidden'
        // Kept shut until the page draws without them.
        return element.animate(heightFrames(element, true), { duration: DURATION, easing: EASING, fill: 'forwards' })
      })
      void Promise.all(motions.map((motion) => motion.finished.catch(() => undefined))).then(commit)
    },
    /** `commit` (which brings lines back), and grow whatever lines are new once they are drawn. */
    open(commit: () => void) {
      const root = list.current
      if (root) {
        const shown = new Set([...root.querySelectorAll(LINES)].map((element) => element.getAttribute('data-entry-id') ?? ''))
        opening.current = { at: performance.now(), shown }
      }
      commit()
    },
  }
}
