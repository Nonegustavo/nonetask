import type { DayKey, Entry } from '../../db/types'
import { dayRange, dayTime, shiftDay } from '../../lib/dates'
import { instanceId, occurrences, seriesTemplate } from '../journal/repeat'
import { plainText } from '../journal/inline'

/** How many days ahead the phone keeps reminders set, so they ring even if the app isn't opened. */
export const AHEAD_DAYS = 7

/** Android keeps a limited number of alarms per app: the nearest ones are enough. */
const MAX_REMINDERS = 64

/** A reminder to set on the phone. */
export interface Reminder {
  /** The notification's number, from `key`: the same bullet always gets the same one. */
  id: number
  /** The bullet's id (or the id its repeating copy will have). */
  key: string
  at: number
  title: string
  body: string
  day: DayKey
}

/** A reminder as set on the phone: the plan's, on the channel that vibrates or the quiet one. */
export type SetReminder = Reminder & { channel: string }

/**
 * What a reminder set on the phone says and how it was set; one that would say something else now is set
 * again. The icon is part of it (for the ones set before it was named on each), and so is ringing at the
 * minute (the ones set before the phone allowed it were left for when Android wanted).
 */
export const reminderSignature = (r: SetReminder, icon: string, exact: boolean): string =>
  `${r.at}|${r.title}|${r.body}|${r.channel}|${icon}|${exact ? 'exato' : 'aproximado'}`

/**
 * What to change on the phone for its reminders to match the plan: which of the pending ones to cancel
 * (gone from the plan, or saying something else than when they were set) and which of the plan to set.
 * `before` is what each said when it was set, by its number. With `all`, every one is set again.
 */
export function reminderChanges<T extends { id: number }>(
  plan: T[],
  pending: number[],
  before: Record<string, string>,
  sign: (reminder: T) => string,
  all = false,
): { cancel: number[]; set: T[] } {
  const wanted = new Map(plan.map((r) => [r.id, r]))
  const cancel = pending.filter((id) => {
    const r = wanted.get(id)
    return all || !r || before[String(id)] !== sign(r)
  })
  const kept = new Set(pending.filter((id) => !cancel.includes(id)))
  return { cancel, set: plan.filter((r) => !kept.has(r.id)) }
}

/** A positive 31-bit number from a text (FNV-1a), never 0. */
export function notificationId(key: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash & 0x7fffffff) || 1
}

/** "10 min", "1 h", "1 h 30 min", "1 dia". */
export function aheadLabel(minutes: number): string {
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? 'dia' : 'dias'}`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(' ')
}

/** "14:30 · evento", "14:30 · tarefa, daqui a 10 min". */
function body(entry: Pick<Entry, 'type'>, time: string, before: number): string {
  const kind = entry.type === 'event' ? 'evento' : 'tarefa'
  return before > 0 ? `${time} · ${kind}, daqui a ${aheadLabel(before)}` : `${time} · ${kind}`
}

/**
 * The reminders to have set now: each open task or event with a time on a day from today on (within
 * `AHEAD_DAYS`), and the repeating ones that will be written on those days, `before` minutes ahead of
 * their time (or the bullet's own `remindBefore`) and still to come. Nearest first.
 */
export function reminderPlan(entries: Entry[], sources: Entry[], now: number, today: DayKey, before: number): Reminder[] {
  const last = shiftDay(today, AHEAD_DAYS)
  const reminders: Reminder[] = []
  const add = (entry: Entry, key: string, day: DayKey) => {
    if (!entry.time || (entry.type !== 'task' && entry.type !== 'event')) return
    const lead = entry.remindBefore ?? before
    const at = dayTime(day, entry.time) - lead * 60_000
    if (at <= now) return
    reminders.push({ id: notificationId(key), key, at, title: plainText(entry.text), body: body(entry, entry.time, lead), day })
  }
  for (const entry of entries) {
    if (entry.deleted || entry.status !== 'open' || entry.log !== 'daily' || !entry.date) continue
    if (entry.date < today || entry.date > last) continue
    add(entry, entry.id, entry.date)
  }
  const written = new Set(entries.map((e) => e.id))
  for (const { source, day } of occurrences(sources, dayRange(today, last), written)) add(seriesTemplate(source), instanceId(source.id, day), day)
  return reminders.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS)
}
