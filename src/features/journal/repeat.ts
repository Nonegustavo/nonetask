import type { DayKey, Entry, Repeat, SeriesLook } from '../../db/types'
import { dayRange, shiftDay } from '../../lib/dates'
import { isWorkday, type HolidaySettings } from '../../lib/holidays'
import { dayOfMonth, monthOf } from '../../lib/months'

/** The id of a repeating bullet's copy on a day: the same on every device, so two never make two copies. */
export const instanceId = (sourceId: string, day: DayKey): string => `${sourceId}~${day}`

const weekday = (day: DayKey): number => new Date(`${day}T12:00:00Z`).getUTCDay()

/** Whether a day is one the rule names, before any shift off a weekend or holiday. */
function ruleNames(repeat: Repeat, sourceDate: DayKey, day: DayKey, settings?: HolidaySettings): boolean {
  switch (repeat.every) {
    case 'day':
      return true
    case 'weekdays':
      return isWorkday(day, settings)
    case 'week':
      return (repeat.days?.length ? repeat.days : [weekday(sourceDate)]).includes(weekday(day))
    case 'month':
      // The source's day of the month, or the month's last day when it is shorter (31 → 30).
      return dayOfMonth(monthOf(day), Number(sourceDate.slice(8, 10))) === day
    case 'year':
      // The source's day and month; 29 February is the 28th in the other years.
      return sourceDate.slice(5, 7) === day.slice(5, 7) && dayOfMonth(monthOf(day), Number(sourceDate.slice(8, 10))) === day
  }
}

/** How far a day off can push a repetition: a long weekend with holidays around it is well under this. */
const SHIFT_REACH = 12

/** Whether a rule moves its days off weekends and holidays. */
export const shifts = (repeat: Repeat): boolean => !!repeat.shift && repeat.every !== 'day' && repeat.every !== 'weekdays'

/**
 * Whether a repeating bullet has a copy on `day`. Its own day already has it (the source), and nothing
 * comes before the day the repetition starts or after the day it ends. With `shift`, a day the rule names
 * that is a weekend or a holiday moves to the next workday (or the one before), and the day itself has no
 * copy then. `settings`: the holidays that count (the app's own, unset).
 */
export function fallsOn(source: Pick<Entry, 'date' | 'repeat'>, day: DayKey, settings?: HolidaySettings): boolean {
  const { repeat, date } = source
  if (!repeat || !date || day <= date || day < repeat.from) return false
  if (repeat.until && day > repeat.until) return false
  if (!shifts(repeat)) return ruleNames(repeat, date, day, settings)
  if (!isWorkday(day, settings)) return false
  const step = repeat.shift === 'previous' ? 1 : -1
  // The named days that land here: this day, or days off next to it (after it when going back to the
  // workday before, before it when going on to the next one).
  for (let i = 0; i <= SHIFT_REACH; i++) {
    const named = shiftDay(day, step * i)
    if (i > 0 && isWorkday(named, settings)) break
    if (named > date && ruleNames(repeat, date, named, settings)) return true
  }
  return false
}

/** What a bullet says, as a series keeps it. */
export const lookOf = (entry: Pick<Entry, 'type' | 'text' | 'priority' | 'inspiration' | 'marks' | 'time'>): SeriesLook => ({
  type: entry.type,
  text: entry.text,
  ...(entry.priority && { priority: true }),
  ...(entry.inspiration && { inspiration: true }),
  ...(entry.marks?.length && { marks: [...entry.marks] }),
  ...(entry.time && { time: entry.time }),
})

/**
 * The first bullet of a series as its next copies should read: itself, or what the series keeps apart
 * (`repeat.look`) when the first bullet or the days from one on were changed alone.
 */
export function seriesTemplate(source: Entry): Entry {
  const look = source.repeat?.look
  if (!look) return source
  return { ...source, priority: undefined, inspiration: undefined, marks: undefined, time: undefined, ...look }
}

/** The copy of a repeating bullet for a day: open, with what the series says now. */
export function repeatCopy(series: Entry, day: DayKey, order: number): Omit<Entry, 'updatedAt' | 'deleted' | 'dirty'> {
  const source = seriesTemplate(series)
  return {
    id: instanceId(source.id, day),
    type: source.type,
    text: source.text,
    ...(source.priority && { priority: true }),
    ...(source.inspiration && { inspiration: true }),
    ...(source.marks?.length && { marks: [...source.marks] }),
    ...(source.time && { time: source.time }),
    ...(source.note && { note: { ...source.note } }),
    ...(source.offCalendar && { offCalendar: true as const }),
    ...(source.remindBefore !== undefined && { remindBefore: source.remindBefore }),
    log: 'daily',
    date: day,
    status: 'open',
    order,
    migrationCount: 0,
    seriesId: source.id,
  }
}

/**
 * Whether a bullet is the source of a series that still runs: it repeats and is there, or it was deleted
 * alone and its series goes on.
 */
export const repeats = (entry: Pick<Entry, 'repeat' | 'deleted'>): boolean => !!entry.repeat && (!entry.deleted || !!entry.repeat.keepsGoing)

/** A day of a series that has no row yet. */
export interface Occurrence {
  source: Entry
  day: DayKey
}

/**
 * The ids of the copies there are, for `occurrences`: a deleted one counts (it stays deleted), but not one
 * that a change of the rule took.
 */
export const writtenIds = (rows: Entry[]): Set<string> => new Set(rows.filter((row) => !(row.deleted && row.dropped)).map((row) => row.id))

/**
 * The days from `from` to `to` where a repeating bullet falls and no copy was written yet (a copy that
 * was deleted counts as written: it stays deleted). `written` holds the ids of `writtenIds`.
 */
export function occurrences(sources: Entry[], days: DayKey[], written: ReadonlySet<string>, settings?: HolidaySettings): Occurrence[] {
  const result: Occurrence[] = []
  for (const source of sources) {
    if (!repeats(source)) continue
    for (const day of days) if (fallsOn(source, day, settings) && !written.has(instanceId(source.id, day))) result.push({ source, day })
  }
  return result
}

/** After every bullet written on a page: where a copy goes when its day is opened. */
const AFTER_WRITTEN = 1_000_000

/**
 * The bullets of the days after `after` (today, or a later day), up to `last`: the ones written, and the copies the repeating ones
 * will have there, which are only written when their day is opened. `rows` holds the deleted rows of those
 * days too, so a copy that was deleted doesn't come back.
 */
export function daysAhead(rows: Entry[], sources: Entry[], after: DayKey, last: DayKey, settings?: HolidaySettings): Entry[] {
  const written = writtenIds(rows)
  const coming = occurrences(sources, dayRange(shiftDay(after, 1), last), written, settings).map(
    ({ source, day }, i): Entry => ({ ...repeatCopy(source, day, AFTER_WRITTEN + i), updatedAt: 0, deleted: 0, dirty: 0 }),
  )
  return [...rows.filter((row) => row.log === 'daily' && !row.deleted && !!row.date && row.date > after && row.date <= last), ...coming]
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** "Todo dia", "Dias úteis", "Toda segunda e quarta", "Todo mês, no dia 15", "Todo ano, em 3 de março", with the shift and the end. */
export function repeatLabel(repeat: Repeat, sourceDate: DayKey): string {
  const shift = shifts(repeat) ? (repeat.shift === 'previous' ? '; num dia não útil, no dia útil antes' : '; num dia não útil, no próximo dia útil') : ''
  const until = repeat.until ? `, até ${repeat.until.slice(8, 10)}/${repeat.until.slice(5, 7)}/${repeat.until.slice(0, 4)}` : ''
  return `${ruleLabel(repeat, sourceDate)}${shift}${until}`
}

function ruleLabel(repeat: Repeat, sourceDate: DayKey): string {
  switch (repeat.every) {
    case 'day':
      return 'Todo dia'
    case 'weekdays':
      return 'Dias úteis'
    case 'week': {
      const days = [...(repeat.days?.length ? repeat.days : [weekday(sourceDate)])].sort()
      if (days.length === 7) return 'Todo dia'
      const names = days.map((d) => WEEKDAYS[d])
      const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`
      return `${days.some((d) => d === 0 || d === 6) && days.length === 1 ? 'Todo' : 'Toda'} ${list}`
    }
    case 'month':
      return `Todo mês, no dia ${Number(sourceDate.slice(8, 10))}`
    case 'year':
      return `Todo ano, em ${yearDayLabel(sourceDate)}`
  }
}

/** "3 de março". */
export const yearDayLabel = (day: DayKey): string => `${Number(day.slice(8, 10))} de ${MONTHS[Number(day.slice(5, 7)) - 1]}`

/** The weekday names, from Sunday, short, for picking the days of a weekly repetition. */
export const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export { weekday as weekdayOf }
