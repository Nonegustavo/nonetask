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
 * before the sibling it was dropped above, or just after the last one showing.
 */
export function fullIndex(all: Line[], shown: Line[], id: string, index: number): number {
  const everyOther = siblingSpans(all, id)
    .map((span) => span.id)
    .filter((other) => other !== id)
  const shownOthers = siblingSpans(shown, id)
    .map((span) => span.id)
    .filter((other) => other !== id)
  if (shownOthers.length === everyOther.length || shownOthers.length === 0) return index
  if (index < shownOthers.length) return everyOther.indexOf(shownOthers[index])
  return everyOther.indexOf(shownOthers.at(-1)!) + 1
}

export interface Dragging {
  id: string
  /** How far the line has moved with the finger. */
  dy: number
  /** The place it would take, and the line (from the list's top) where the gap shows. */
  index: number
  markY: number
  depth: number
}

/**
 * Holding a line lifts it; dragging moves it up and down among its siblings, and letting go puts it
 * there (`onDrop` with its new place). Letting go of a lifted line without moving it is a long press
 * (`onPress`: the line's detailed editing opens). Until the hold is over, the finger scrolls and turns
 * the page as always; once the line is up, the page stays still. A tap still opens the line.
 */
export function useReorder(lines: Line[], onDrop: (id: string, index: number) => void, onPress?: (id: string) => void) {
  const list = useRef<HTMLUListElement>(null)
  const [dragging, setDragging] = useState<Dragging>()
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])

  const start = (event: ReactPointerEvent<HTMLElement>, entry: Entry, depth: number) => {
    if (event.button !== 0 || !event.isPrimary) return
    stop.current?.()
    const pointer = event.pointerId
    const x0 = event.clientX
    const y0 = event.clientY
    let active: { others: Slot[]; gapAfter: Map<string, number>; listTop: number; current: Dragging } | undefined

    const measure = () => {
      const root = list.current
      if (!root) return undefined
      const rect = (id: string) => root.querySelector(`[data-entry-id="${CSS.escape(id)}"]`)?.getBoundingClientRect()
      const spans = siblingSpans(lines, entry.id).filter((span) => span.id !== entry.id)
      const others: Slot[] = []
      const gapAfter = new Map<string, number>()
      for (const span of spans) {
        const top = rect(span.id)
        const bottom = rect(span.last)
        if (!top || !bottom) continue
        others.push({ id: span.id, top: top.top, bottom: top.bottom })
        gapAfter.set(span.id, bottom.bottom)
      }
      return { others, gapAfter, listTop: root.getBoundingClientRect().top }
    }

    const place = (y: number): Dragging => {
      const { others, gapAfter, listTop } = active!
      const index = dropIndex(others, y)
      const markY = index < others.length ? others[index].top : others.length ? gapAfter.get(others.at(-1)!.id)! : y0
      return { id: entry.id, dy: y - y0, index, markY: markY - listTop, depth }
    }

    const timer = setTimeout(() => {
      const measured = measure()
      if (!measured) return finish()
      active = { ...measured, current: undefined as unknown as Dragging }
      active.current = place(y0)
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
      active.current = place(e.clientY)
      setDragging(active.current)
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
        // Held and let go where it was: the detailed editing, not a move.
        const still = Math.abs(e.clientY - y0) <= SLOP && Math.abs(e.clientX - x0) <= SLOP * 2
        if (e.type === 'pointerup') {
          if (still && onPress) onPress(entry.id)
          else onDrop(entry.id, index)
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
