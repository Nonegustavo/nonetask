import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { cx } from '../../components/ui'
import { scrollToMiddle } from '../../lib/scroll'

/** How long what was found stays tinted before it fades back into the page. */
const TINT_MS = 1800
/** How long it is kept in sight while the page above it still comes in (the other apps' lines, a tracker's grid). */
const SETTLE_MS = 700
/** Any of these, and where the screen is becomes the reader's business. */
const HANDS = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const

/**
 * What a page was opened at from the search (a bullet, the page's reflection): once it is drawn (`there`), it is
 * brought to the middle of the screen and tinted for a moment. Returns whether it is tinted now. `find` gives its
 * element.
 */
export function useFound(id: string | undefined, there: boolean, find: () => Element | null | undefined): boolean {
  const [tinted, setTinted] = useState<string>()
  // The one the page was already brought to.
  const reached = useRef<string>(undefined)
  const element = useEffectEvent(find)
  useLayoutEffect(() => {
    if (!id) reached.current = undefined
    if (!id || !there || reached.current === id) return
    reached.current = id
    setTinted(id)
    const until = performance.now() + SETTLE_MS
    let frame = 0
    const follow = () => {
      const found = element()
      if (found) scrollToMiddle(found)
      frame = performance.now() < until ? requestAnimationFrame(follow) : 0
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
      for (const hand of HANDS) window.removeEventListener(hand, stop, true)
    }
    for (const hand of HANDS) window.addEventListener(hand, stop, { capture: true, passive: true })
    follow()
    return () => {
      // Cut short before the page settled: if it comes again, it starts over.
      if (frame) reached.current = undefined
      stop()
    }
  }, [id, there])
  useEffect(() => {
    if (!tinted) return
    const timer = setTimeout(() => setTinted(undefined), TINT_MS)
    return () => clearTimeout(timer)
  }, [tinted])
  return tinted !== undefined && tinted === id
}

/** How what was found looks: tinted at first and then fading; beside the search (`stays`), it goes on marked while it is the one chosen. */
export const foundClass = (tinted: boolean, stays: boolean | undefined): string =>
  cx('rounded-md transition-[background-color,box-shadow] duration-700', tinted ? 'bg-accent/25' : stays && 'bg-accent/10', stays && 'ring-1 ring-accent-ink/50 ring-inset')
