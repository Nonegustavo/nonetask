import type { DayKey, Entry } from '../../db/types'
import { dayRange, shiftDay } from '../../lib/dates'
import { bulletSign, pageLines } from '../journal/logic'
import { instanceId, occurrences, repeatCopy } from '../journal/repeat'
import { plainText } from '../journal/inline'

/** How far ahead the widget knows the pages, so it stays right for days without the app. */
export const AHEAD_DAYS = 6
/** Lines kept per day: more than the widget shows, so a taller widget fills up. */
const MAX_LINES = 30

/** One line of the widget: its sign, its time, its text, whether it's closed, and how deep it hangs. */
export interface WidgetLine {
  sign: string
  time: string
  text: string
  closed: boolean
  /** Struck through, as the app shows a dropped task. */
  cancelled: boolean
  depth: number
}

/** What the native widget keeps (WidgetPlugin.kt): the day it was sent, and the pages from then on. */
export interface WidgetData {
  date: DayKey
  /** JSON of `Record<DayKey, WidgetLine[]>`: the native side keeps it as one text. */
  days: string
}

/**
 * The day pages from today to `AHEAD_DAYS` on, as the app shows them. A repeating bullet whose copy
 * isn't written yet for a day ahead shows on that day too.
 */
export function widgetData(entries: Entry[], sources: Entry[], today: DayKey): WidgetData {
  const days = dayRange(today, shiftDay(today, AHEAD_DAYS))
  const alive = entries.filter((entry) => !entry.deleted && entry.log === 'daily' && entry.date && entry.date >= days[0] && entry.date <= days[days.length - 1])
  const written = new Set(entries.map((entry) => entry.id))
  const byDay = new Map<DayKey, Entry[]>(days.map((day) => [day, []]))
  for (const entry of alive) byDay.get(entry.date!)?.push(entry)
  for (const { source, day } of occurrences(sources, days, written)) {
    const page = byDay.get(day)
    if (!page || written.has(instanceId(source.id, day))) continue
    const order = page.reduce((max, e) => (e.parentId ? max : Math.max(max, e.order + 1)), 0)
    page.push({ ...repeatCopy(source, day, order), updatedAt: 0, deleted: 0, dirty: 0 })
  }
  const pages: Record<DayKey, WidgetLine[]> = {}
  for (const [day, page] of byDay) {
    pages[day] = pageLines(page)
      .slice(0, MAX_LINES)
      .map(({ entry, depth }) => ({
        sign: bulletSign(entry),
        time: entry.time ?? '',
        text: plainText(entry.text),
        closed: entry.status !== 'open',
        cancelled: entry.status === 'cancelled',
        depth: Math.min(depth, 3),
      }))
  }
  return { date: today, days: JSON.stringify(pages) }
}
