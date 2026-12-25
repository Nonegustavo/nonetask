import { reducedMotion } from '../lib/motion'
import { copyOf, type Copy } from './sheetMotion'

/**
 * How a screen opened over another (a collection over the list of them, on the phone) leaves: it slides back out
 * to the right, and the screen it was opened from, which stayed under it, is there again as it was left.
 *
 * As with a sheet (sheetMotion.ts), React takes the screen off the page at once: what is seen leaving is a copy of
 * it, taken while it was still whole. The way in is the screen's own (`enter="side"` on its Page).
 */

/** The time and the pace of the way out: the same as the way in (the `side` keyframes) and as the screen under it. */
const SIDE_MS = 260
const SIDE_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

/** What the page looks for to know the screen in use (what scrolls, the way back): a copy answers to none of it. */
const MARKS = ['data-scroller', 'data-back']

/** Puts the copy over the screen that was under its screen and slides it away. */
function leave({ layer, kept, scrolled }: Copy, under: HTMLElement) {
  // React is done with the screen: its pictures and fields can go on in the copy, as they were.
  for (const [from, element] of kept) element.replaceWith(from)
  for (const mark of MARKS) for (const part of layer.querySelectorAll(`[${mark}]`)) part.removeAttribute(mark)
  under.append(layer)
  const all = layer.querySelectorAll('*')
  for (const [index, left, top] of scrolled) all[index]?.scrollTo(left, top)
  const done = () => layer.remove()
  try {
    layer.animate({ transform: ['translateX(0)', 'translateX(100%)'] }, { duration: SIDE_MS, easing: SIDE_EASE, fill: 'forwards' }).finished.then(done, done)
  } catch {
    done()
  }
}

/**
 * Called with the layer of a screen that is over another, once it is on the page. What it returns is to be called
 * as React is about to take the screen off the page: by the cleanup of a layout effect of the component that draws
 * the layer, which React runs before it undoes anything inside.
 */
export function screenOnPage(layer: HTMLElement): () => void {
  return () => {
    const stack = layer.parentElement
    if (!stack || reducedMotion()) return
    const copy = copyOf(layer)
    // Only once React is done with the page, and only a screen that left the one under it there: not a cleanup
    // that leaves the screen (in development every effect runs twice), nor the two going away together.
    queueMicrotask(() => {
      if (!layer.isConnected && stack.isConnected) leave(copy, stack)
    })
  }
}
