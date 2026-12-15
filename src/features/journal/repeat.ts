import type { DayKey, Entry, Repeat } from '../../db/types'
import { isBusinessDay } from '../../lib/businessDays'
import { dayOfMonth, monthOf } from '../../lib/months'

/** The id of a repeating bullet's copy on a day: the same on every device, so two never make two copies. */
export const instanceId = (sourceId: string, day: DayKey): string => `${sourceId}~${day}`

const weekday = (day: DayKey): number => new Date(`${day}T12:00:00Z`).getUTCDay()

/**
 * Whether a repeating bullet has a copy on `day`. Its own day already has it (the source), and nothing
 * comes before the day the repetition starts.
 */
export function fallsOn(source: Pick<Entry, 'date' | 'repeat'>, day: DayKey): boolean {
  const { repeat, date } = source
  if (!repeat || !date || day <= date || day < repeat.from) return false
  switch (repeat.every) {
    case 'day':
      return true
    case 'weekdays':
      return isBusinessDay(day)
    case 'week':
      return (repeat.days?.length ? repeat.days : [weekday(date)]).includes(weekday(day))
    case 'month':
      // The source's day of the month, or the month's last day when it is shorter (31 → 30).
      return dayOfMonth(monthOf(day), Number(date.slice(8, 10))) === day
  }
}

/** The copy of a repeating bullet for a day: open, with what the source says now. */
export function repeatCopy(source: Entry, day: DayKey, order: number): Omit<Entry, 'updatedAt' | 'deleted' | 'dirty'> {
  return {
    id: instanceId(source.id, day),
    type: source.type,
    text: source.text,
    ...(source.priority && { priority: true }),
    ...(source.inspiration && { inspiration: true }),
    ...(source.marks?.length && { marks: [...source.marks] }),
    ...(source.time && { time: source.time }),
    ...(source.note && { note: { ...source.note } }),
    log: 'daily',
    date: day,
    status: 'open',
    order,
    migrationCount: 0,
    seriesId: source.id,
  }
}

/** A day of a series that has no row yet. */
export interface Occurrence {
  source: Entry
  day: DayKey
}

/**
 * The days from `from` to `to` where a repeating bullet falls and no copy was written yet (a copy that
 * was deleted counts as written: it stays deleted). `written` holds the ids of the rows there are.
 */
export function occurrences(sources: Entry[], days: DayKey[], written: ReadonlySet<string>): Occurrence[] {
  const result: Occurrence[] = []
  for (const source of sources) {
    if (source.deleted || !source.repeat) continue
    for (const day of days) if (fallsOn(source, day) && !written.has(instanceId(source.id, day))) result.push({ source, day })
  }
  return result
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

/** "Todo dia", "Dias úteis", "Toda segunda e quarta", "Todo mês, no dia 15". */
export function repeatLabel(repeat: Repeat, sourceDate: DayKey): string {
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
  }
}

/** The weekday names, from Sunday, short, for picking the days of a weekly repetition. */
export const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export { weekday as weekdayOf }
