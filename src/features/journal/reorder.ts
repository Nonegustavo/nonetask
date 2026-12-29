import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Entry } from '../../db/types'
import { feedback } from '../../lib/haptics'
import type { Line } from './logic'

/** How long a finger rests on a line before the line lifts and can be dragged. */
export const HOLD_MS = 450
/** How far the finger may wander during the hold (it scrolls or turns the page instead). */
const SLOP = 8

/** A sibling's line on screen, measured when the drag starts. */
export interface Slot {
  id: string
  top: number
  bottom: number
}

/**
 * Where a line dropped at `y` goes among its siblings (the other lines under the same parent, top to
 * bottom): before the first one whose middle is below the finger.
 */
export function dropIndex(others: Slot[], y: number): number {
  const index = others.findIndex((slot) => y < (slot.top + slot.bottom) / 2)
  return index === -1 ? others.length : index
}

/** The siblings of a line, in the page's order, and where each one's own lines end (its children go with it). */
export function siblingSpans(lines: Line[], id: string): { id: string; last: string }[] {
  const at = lines.findIndex((line) => line.entry.id === id)
  if (at === -1) return []
  const { depth } = lines[at]
  const parent = lines[at].entry.parentId
  const spans: { id: string; last: string }[] = []
  lines.forEach((line, i) => {
    if (line.depth !== depth || (line.entry.parentId ?? undefined) !== (parent ?? undefined)) return
    let end = i
    while (end + 1 < lines.length && lines[end + 1].depth > depth) end++
    spans.push({ id: line.entry.id, last: lines[end].entry.id })
  })
  return spans
}

/**
 * A place among the siblings on screen (`shown`, with done bullets hidden) as a place among all of them:
 * before the sibling it was dropped above, or just after the last one showing. With none of them on screen,
 * nothing says where it went: it stays where it was.
 */
export function fullIndex(all: Line[], shown: Line[], id: string, index: number): number {
  const siblings = siblingSpans(all, id).map((span) => span.id)
  const everyOther = siblings.filter((other) => other !== id)
  const shownOthers = siblingSpans(shown, id)
    .map((span) => span.id)
    .filter((other) => other !== id)
  if (shownOthers.length === everyOther.length) return index
  if (shownOthers.length === 0) return siblings.indexOf(id)
  if (index < shownOthers.length) return everyOther.indexOf(shownOthers[index])
  return everyOther.indexOf(shownOthers.at(-1)!) + 1
}

/**
 * How a line of a list steps aside while another is dragged over it, in a list that makes room for the dragged
 * line: one place down (1), one up (-1), or not at all. `at` and `from` are places in the list as it is drawn (the
 * dragged line is at `from`); `to` is the place the dragged line would take among the others.
 */
export function stepAside(at: number, from: number, to: number): -1 | 0 | 1 {
  if (at < from && at >= to) return 1
  if (at > from && at - 1 < to) return -1
  return 0
}

export interface Dragging {
  id: string
  /** How far the line has moved with the finger. */
  dy: number
  /** The place it would take, and the line (from the list's top) where the gap shows. */
  index: number
  markY: number
  depth: number
  /** How tall the lifted line is, for a list that makes room for it where it would go. */
  height: number
}

/** How near the edge of what scrolls a lifted line makes it scroll, and how fast at the very edge (px a second). */
const EDGE = 56
const EDGE_SPEED = 720

/** What scrolls a list up and down, when it is a part of the page that does (not the page itself). */
function scrollerOf(element: HTMLElement): HTMLElement | undefined {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node
  }
  return undefined
}

/** What a list tells the hold and drag of its lines. */
export interface HeldList {
  /** The lines `id` can go among (itself left out), top to bottom, each with the last of its own lines. */
  others: (id: string) => { id: string; last: string }[]
  /** How the line `id` is found under the list. */
  selector: (id: string) => string
  onDrop: (id: string, index: number) => void
  onPress?: (id: string) => void
  /** Whether what scrolls the list scrolls under a line dragged to its top or bottom edge. */
  scrolls?: boolean
}

/**
 * Holding a line lifts it; dragging moves it up and down among the others, and letting go puts it
 * there (`onDrop` with its new place). Letting go of a lifted line without moving it is a long press
 * (`onPress`). Until the hold is over, the finger scrolls and turns the page as always; once the line
 * is up, the page stays still. A tap still opens the line.
 */
export function useHoldDrag<L extends HTMLElement = HTMLUListElement>({ others: othersOf, selector, onDrop, onPress, scrolls = false }: HeldList) {
  const list = useRef<L>(null)
  const [dragging, setDragging] = useState<Dragging>()
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])

  const start = (event: ReactPointerEvent<HTMLElement>, id: string, depth = 0) => {
    if (event.button !== 0 || !event.isPrimary) return
    stop.current?.()
    const pointer = event.pointerId
    const x0 = event.clientX
    const y0 = event.clientY
    let active: { others: Slot[]; gapAfter: Map<string, number>; listTop: number; height: number; scroller?: HTMLElement; scroll0: number; current: Dragging } | undefined
    // Where the finger is, and the frame that scrolls the list under it while it is at an edge.
    let y = y0
    let frame = 0
    let framed = 0

    const measure = () => {
      const root = list.current
      if (!root) return undefined
      const rect = (line: string) => root.querySelector(selector(line))?.getBoundingClientRect()
      const others: Slot[] = []
      const gapAfter = new Map<string, number>()
      for (const span of othersOf(id)) {
        const top = rect(span.id)
        const bottom = rect(span.last)
        if (!top || !bottom) continue
        others.push({ id: span.id, top: top.top, bottom: top.bottom })
        gapAfter.set(span.id, bottom.bottom)
      }
      const scroller = scrolls ? scrollerOf(root) : undefined
      return { others, gapAfter, listTop: root.getBoundingClientRect().top, height: rect(id)?.height ?? 0, scroller, scroll0: scroller?.scrollTop ?? 0 }
    }

    const place = (): Dragging => {
      const { others, gapAfter, listTop, height, scroller, scroll0 } = active!
      // What the list scrolled since the line went up: the places were measured before that.
      const scrolled = (scroller?.scrollTop ?? 0) - scroll0
      const index = dropIndex(others, y + scrolled)
      const markY = index < others.length ? others[index].top : others.length ? gapAfter.get(others.at(-1)!.id)! : y0
      return { id, dy: y - y0 + scrolled, index, markY: markY - listTop, depth, height }
    }

    /** How hard the finger pulls the list: -1 at its top edge, 1 at its bottom edge, 0 away from both. */
    const pull = () => {
      const scroller = active?.scroller
      if (!scroller) return 0
      const { top, bottom } = scroller.getBoundingClientRect()
      if (y < top + EDGE) return -Math.min(1, (top + EDGE - y) / EDGE)
      if (y > bottom - EDGE) return Math.min(1, (y - (bottom - EDGE)) / EDGE)
      return 0
    }
    const scroll = (now: number) => {
      frame = 0
      const scroller = active?.scroller
      const by = pull()
      if (!scroller || by === 0) return
      const step = Math.max(1, (Math.abs(by) * EDGE_SPEED * Math.min(now - framed, 50)) / 1000)
      framed = now
      const from = scroller.scrollTop
      scroller.scrollTop = from + Math.sign(by) * step
      if (scroller.scrollTop !== from) {
        active!.current = place()
        setDragging(active!.current)
      }
      frame = requestAnimationFrame(scroll)
    }

    const timer = setTimeout(() => {
      const measured = measure()
      if (!measured) return finish()
      active = { ...measured, current: undefined as unknown as Dragging }
      active.current = place()
      feedback('hold')
      setDragging(active.current)
    }, HOLD_MS)

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      if (!active) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) > SLOP) finish()
        return
      }
      // Ours from here: the page doesn't turn under a lifted line.
      e.stopImmediatePropagation()
      y = e.clientY
      active.current = place()
      setDragging(active.current)
      if (!frame && pull() !== 0) {
        framed = performance.now()
        frame = requestAnimationFrame(scroll)
      }
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      if (active) {
        e.stopImmediatePropagation()
        const { index } = active.current
        // The tap that the release makes is not an open.
        const swallow = (click: Event) => {
          click.preventDefault()
          click.stopPropagation()
        }
        window.addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 400)
        // Held and let go where it was (and the list didn't scroll under it): a long press, not a move.
        const scrolled = (active.scroller?.scrollTop ?? 0) !== active.scroll0
        const still = !scrolled && Math.abs(e.clientY - y0) <= SLOP && Math.abs(e.clientX - x0) <= SLOP * 2
        if (e.type === 'pointerup') {
          if (still && onPress) onPress(id)
          else onDrop(id, index)
        }
      }
      finish()
    }
    // The browser would scroll the page under the finger: once the line is up, it doesn't.
    const touch = (e: TouchEvent) => {
      if (active && e.cancelable) e.preventDefault()
    }
    const menu = (e: Event) => e.preventDefault()

    function finish() {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move, { capture: true })
      window.removeEventListener('pointerup', end, { capture: true })
      window.removeEventListener('pointercancel', end, { capture: true })
      window.removeEventListener('touchmove', touch, { capture: true })
      window.removeEventListener('contextmenu', menu, { capture: true })
      active = undefined
      stop.current = undefined
      setDragging(undefined)
    }
    stop.current = finish
    window.addEventListener('pointermove', move, { capture: true })
    window.addEventListener('pointerup', end, { capture: true })
    window.addEventListener('pointercancel', end, { capture: true })
    window.addEventListener('touchmove', touch, { capture: true, passive: false })
    window.addEventListener('contextmenu', menu, { capture: true })
  }

  return { list, dragging, start }
}

/**
 * The hold and drag of a page's bullets: a line moves among its siblings (the lines under the same parent), its
 * own lines going with it. Letting go of a lifted line without moving it marks it (`onPress`).
 */
export function useReorder(lines: Line[], onDrop: (id: string, index: number) => void, onPress?: (id: string) => void) {
  const { list, dragging, start } = useHoldDrag({
    others: (id) => siblingSpans(lines, id).filter((span) => span.id !== id),
    selector: (id) => `[data-entry-id="${CSS.escape(id)}"]`,
    onDrop,
    onPress,
  })
  return { list, dragging, start: (event: ReactPointerEvent<HTMLElement>, entry: Entry, depth: number) => start(event, entry.id, depth) }
}
