/**
 * What scrolls. On the phone the screen's content scrolls on its own (`data-scroller`), between the bars at the
 * top and at the bottom, so reaching its end bounces the content alone and never the whole page. On the computer
 * the page itself scrolls, as always. Whoever moves or reads the scroll asks here for the right one.
 */

/** The part of the screen that scrolls on its own, on the phone; undefined where the page scrolls. */
export function ownScroller(): HTMLElement | undefined {
  // A screen on its way in or out: the last one on the page is the one coming.
  const all = document.querySelectorAll<HTMLElement>('[data-scroller]')
  const element = all[all.length - 1]
  if (!element) return undefined
  const { overflowY } = getComputedStyle(element)
  return overflowY === 'auto' || overflowY === 'scroll' ? element : undefined
}

/** The element whose scroll is the screen's. */
export const screenScroller = (): HTMLElement => ownScroller() ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement

/** How far down the screen is. */
export const scrollTop = (): number => screenScroller().scrollTop

/** Puts the screen `top` px down. */
export function scrollScreen(top: number, behavior: ScrollBehavior = 'auto'): void {
  screenScroller().scrollTo({ top, behavior })
}

/** The classes of an element that scrolls the screen on the phone (with `data-scroller` on it). */
export const SCROLLER = 'max-lg:min-h-0 max-lg:flex-1 max-lg:touch-pan-y max-lg:touch-pinch-zoom max-lg:overflow-x-hidden max-lg:overflow-y-auto max-lg:overscroll-contain'

/** What scrolls an element: the nearest box around it with a scroll of its own, else the page. */
function scrollerOf(element: Element): HTMLElement | undefined {
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box)
    if (overflowY === 'auto' || overflowY === 'scroll') return box
  }
  return undefined
}

/**
 * Brings an element into sight, in the middle of what scrolls around it (one taller than that shows from its start).
 * One already well in sight stays where it is.
 */
export function scrollToMiddle(element: Element): void {
  const own = scrollerOf(element)
  const box = own?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight, height: window.innerHeight }
  const rect = element.getBoundingClientRect()
  // The bars that stay at the top of the page (its title, the week) cover some of it.
  if (rect.top >= box.top + box.height / 4 && rect.bottom <= box.bottom - box.height / 8) return
  const above = Math.max((box.height - rect.height) / 2, box.height / 4)
  const scroller = own ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement
  scroller.scrollTo({ top: scroller.scrollTop + rect.top - box.top - above })
}
