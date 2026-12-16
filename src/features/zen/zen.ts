import type { Entry } from '../../db/types'
import type { LinkedItem } from '../linked/items'
import type { Line } from '../journal/logic'

/**
 * The zen screen: only the day's tasks, nothing else on the screen. A task counts when it is still to
 * do or was done on the day (crossed, unless done ones are hidden); notes, events and bullets moved or
 * dropped stay off. A subtask keeps its indent only under a task that shows: under a note it moves out.
 */
export function zenLines(lines: Line[], hideDone: boolean): Line[] {
  const kept: Line[] = []
  // The depth on the page of each task shown above, by the page's depth, to count how deep it hangs here.
  const shownAbove: number[] = []
  for (const { entry, depth } of lines) {
    while (shownAbove.length > 0 && shownAbove[shownAbove.length - 1] >= depth) shownAbove.pop()
    if (!isZenTask(entry, hideDone)) continue
    kept.push({ entry, depth: shownAbove.length })
    shownAbove.push(depth)
  }
  return kept
}

const isZenTask = (entry: Entry, hideDone: boolean): boolean =>
  entry.type === 'task' && (entry.status === 'open' || (entry.status === 'done' && !hideDone))

/**
 * The other apps' lines that go on the zen screen, when the settings say they do: the ones still open
 * (or late), and the done ones unless done ones are hidden. Skipped and missed lines stay off.
 */
export function zenLinked(items: LinkedItem[], hideDone: boolean): LinkedItem[] {
  return items.filter((item) => item.state === 'open' || item.state === 'late' || (item.state === 'done' && !hideDone))
}

/** A tap on the screen: where and when. */
export interface Tap {
  x: number
  y: number
  at: number
}

/** How close two taps must be, in time (ms) and place (px), to count as a double tap. */
export const DOUBLE_TAP = { ms: 350, px: 40 } as const

/** Whether this tap and the one before it make a double tap (the way out of the zen screen). */
export function isDoubleTap(before: Tap | undefined, now: Tap): boolean {
  if (!before) return false
  const elapsed = now.at - before.at
  return elapsed >= 0 && elapsed <= DOUBLE_TAP.ms && Math.hypot(now.x - before.x, now.y - before.y) <= DOUBLE_TAP.px
}
