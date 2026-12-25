import { useLayoutEffect, useRef, type RefObject } from 'react'

/** How long a move waits for its lines to be drawn in their new places before it gives up animating. */
const WAIT_MS = 1200
const LINES = '[data-entry-id], [data-writer]'

const key = (element: Element): string => element.getAttribute('data-entry-id') ?? 'writer'

/**
 * Lines that change places glide there instead of jumping: `arm()` notes where each line is, just before
 * a move (Avançar, Recuar, Subir, Descer), and once the page draws them in their new places each line
 * slides from where it was. The move itself is saved at once; only the drawing eases.
 *
 * A list of something else says which of its elements are its lines (`lines`) and how each is told apart (`keyOf`).
 */
export function useSwapMotion(list: RefObject<HTMLElement | null>, lines: string = LINES, keyOf: (element: Element) => string = key): () => void {
  const before = useRef<{ at: number; tops: Map<string, number> }>(undefined)

  useLayoutEffect(() => {
    const pending = before.current
    const root = list.current
    if (!pending || !root) return
    if (performance.now() - pending.at > WAIT_MS) {
      before.current = undefined
      return
    }
    const moved: [HTMLElement, number][] = []
    for (const element of root.querySelectorAll<HTMLElement>(lines)) {
      const was = pending.tops.get(keyOf(element))
      if (was === undefined) continue
      const dy = was - element.getBoundingClientRect().top
      if (Math.abs(dy) > 1) moved.push([element, dy])
    }
    // Nothing moved yet: the page hasn't been drawn with the move (it is still being saved).
    if (moved.length === 0) return
    before.current = undefined
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    for (const [element, dy] of moved) {
      element.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], {
        duration: 220,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      })
    }
  })

  return () => {
    const root = list.current
    if (!root) return
    const tops = new Map<string, number>()
    for (const element of root.querySelectorAll(lines)) tops.set(keyOf(element), element.getBoundingClientRect().top)
    before.current = { at: performance.now(), tops }
  }
}
