import type { DayKey, Entry, Reflection } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { dayOfMonth, monthOf, shiftMonth } from '../../lib/months'
import { isOpenTask } from '../journal/logic'
import { entryMarks } from '../journal/marks'

/** The filters that are a word (as they go in the address); the signs and the period are apart. */
export type FilterName = 'abertas' | 'concluidas' | 'eventos' | 'notas' | 'reflexoes'

/** A stretch of time: a named one, or two days chosen. */
export type Period = NamedPeriod | { from: DayKey; to: DayKey }
export type NamedPeriod = 'este-mes' | 'mes-passado' | 'este-ano' | 'ano-passado'

/** What is asked of a result besides the words. Two of the same family add up (events or notes); the families cut each other (notes of this month). */
export interface Filters {
  on: readonly FilterName[]
  /** The signs ("*", "!" and the ones made in Ajustes): any of them. */
  signs: readonly string[]
  period?: Period
}

export const NO_FILTERS: Filters = { on: [], signs: [] }

export const hasFilters = (filters: Filters): boolean => filters.on.length > 0 || filters.signs.length > 0 || filters.period !== undefined

export const FILTER_LABEL: Record<FilterName, string> = { abertas: 'Abertas', concluidas: 'Concluídas', eventos: 'Eventos', notas: 'Notas', reflexoes: 'Reflexões' }

export const PERIOD_LABEL: Record<NamedPeriod, string> = { 'este-mes': 'Este mês', 'mes-passado': 'Mês passado', 'este-ano': 'Este ano', 'ano-passado': 'Ano passado' }

/** A note is never done nor to do, an event isn't a task to do, and a reflection has no sign: together they would never find anything. */
const NEVER_TOGETHER: [FilterName, FilterName][] = [
  ['abertas', 'eventos'],
  ['abertas', 'notas'],
  ['abertas', 'reflexoes'],
  ['concluidas', 'notas'],
  ['concluidas', 'reflexoes'],
]

const clash = (a: FilterName, b: FilterName) => NEVER_TOGETHER.some(([x, y]) => (x === a && y === b) || (x === b && y === a))

/** A filter put on or taken off. Putting it on lets go of the ones that could never be true along with it. */
export function toggleFilter(filters: Filters, name: FilterName): Filters {
  if (filters.on.includes(name)) return { ...filters, on: filters.on.filter((other) => other !== name) }
  return { ...filters, on: [...filters.on.filter((other) => !clash(other, name)), name], signs: name === 'reflexoes' ? [] : filters.signs }
}

export function toggleSign(filters: Filters, sign: string): Filters {
  if (filters.signs.includes(sign)) return { ...filters, signs: filters.signs.filter((other) => other !== sign) }
  return { ...filters, on: filters.on.filter((name) => name !== 'reflexoes'), signs: [...filters.signs, sign] }
}

/** The first and the last day of a period. */
export function periodDays(period: Period, today: DayKey): { from: DayKey; to: DayKey } {
  if (typeof period === 'object') return period.from <= period.to ? period : { from: period.to, to: period.from }
  const month = monthOf(today)
  const year = Number(today.slice(0, 4))
  switch (period) {
    case 'este-mes':
      return { from: `${month}-01`, to: dayOfMonth(month, 31) }
    case 'mes-passado':
      return { from: `${shiftMonth(month, -1)}-01`, to: dayOfMonth(shiftMonth(month, -1), 31) }
    case 'este-ano':
      return { from: `${year}-01-01`, to: `${year}-12-31` }
    case 'ano-passado':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }
  }
}

/** A period in a few words: "Este mês", "10/12 a 20/12", with the years when they aren't this one. */
export function periodLabel(period: Period, today: DayKey): string {
  if (typeof period !== 'object') return PERIOD_LABEL[period]
  const { from, to } = periodDays(period, today)
  const year = today.slice(0, 4)
  const pattern = from.startsWith(year) && to.startsWith(year) ? 'dd/MM' : 'dd/MM/yy'
  return from === to ? formatDay(from, pattern) : `${formatDay(from, pattern)} a ${formatDay(to, pattern)}`
}

/** The filters as two questions, one for a bullet and one for a reflection. */
export function sieve(filters: Filters, today: DayKey): { entry: (entry: Entry) => boolean; reflection: (reflection: Reflection) => boolean } {
  const on = (name: FilterName) => filters.on.includes(name)
  const status = on('abertas') || on('concluidas')
  const kinds = on('eventos') || on('notas') || on('reflexoes')
  const days = filters.period && periodDays(filters.period, today)
  const months = days && { from: monthOf(days.from), to: monthOf(days.to) }
  /** A month's list is in a period that touches the month; a collection's page has no time. */
  const inTime = ({ date, month }: { date?: DayKey; month?: string }) =>
    !days || (date ? date >= days.from && date <= days.to : !!month && month >= months!.from && month <= months!.to)
  return {
    entry: (entry) => {
      // A repeating task missed on a day that passed isn't to do any more: the next day brings another (as in the review).
      const toDo = isOpenTask(entry) && !((entry.repeat || entry.seriesId) && !!entry.date && entry.date < today)
      if (status && !((on('abertas') && toDo) || (on('concluidas') && entry.status === 'done' && entry.type !== 'note'))) return false
      if (kinds && !((on('eventos') && entry.type === 'event') || (on('notas') && entry.type === 'note'))) return false
      if (filters.signs.length > 0) {
        const marks = entryMarks(entry)
        if (!filters.signs.some((sign) => marks.includes(sign))) return false
      }
      return inTime(entry)
    },
    reflection: (reflection) => !status && filters.signs.length === 0 && (!kinds || on('reflexoes')) && inTime(reflection),
  }
}

const NAMES = Object.keys(FILTER_LABEL) as FilterName[]
const DAYS = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/

/** The filters written in the search's address (`filtro`, `sinal`, `periodo`). */
export function readFilters(params: URLSearchParams): Filters {
  const period = params.get('periodo') ?? ''
  const days = DAYS.exec(period)
  return {
    on: params.getAll('filtro').filter((name): name is FilterName => NAMES.includes(name as FilterName)),
    signs: params.getAll('sinal').filter(Boolean),
    ...(days ? { period: { from: days[1], to: days[2] } } : Object.hasOwn(PERIOD_LABEL, period) ? { period: period as NamedPeriod } : {}),
  }
}

/** The search's address, with its words and its filters. */
export function searchAddress(query: string, filters: Filters): string {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query)
  for (const name of filters.on) params.append('filtro', name)
  for (const sign of filters.signs) params.append('sinal', sign)
  if (filters.period) params.set('periodo', typeof filters.period === 'object' ? `${filters.period.from}_${filters.period.to}` : filters.period)
  const text = params.toString()
  return text ? `/busca?${text}` : '/busca'
}
