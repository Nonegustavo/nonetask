import type { DayKey } from '../db/types'
import { shiftDay } from './dates'

const pad = (n: number) => String(n).padStart(2, '0')

/** Easter Sunday of a year (the Gregorian computation): Carnaval, Sexta-feira Santa and Corpus Christi move with it. */
export function easter(year: number): DayKey {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${pad(month)}-${pad(day)}`
}

/** What kind of day off it is, for the list in Ajustes. */
export type HolidayKind = 'nacional' | 'facultativo' | 'estadual' | 'municipal' | 'seu'

export interface Holiday {
  date: DayKey
  name: string
  kind: HolidayKind
}

/** A city whose holidays the app knows. */
export type CityId = 'gravatai' | 'porto-alegre'

export const CITIES: { id: CityId; name: string }[] = [
  { id: 'gravatai', name: 'Gravataí' },
  { id: 'porto-alegre', name: 'Porto Alegre' },
]

/** A holiday of one's own: every year on a day ("MM-DD"), or once ("AAAA-MM-DD"). */
export interface OwnHoliday {
  date: string
  name: string
}

/** Which days count as holidays, besides the national ones (always on). */
export interface HolidaySettings {
  /** Carnaval, Monday and Tuesday (ponto facultativo, not a law). */
  carnaval: boolean
  /** Rio Grande do Sul: 20 de setembro. */
  state: boolean
  /** The cities whose holidays count (Corpus Christi comes with them). */
  cities: CityId[]
  own: OwnHoliday[]
}

export const DEFAULT_HOLIDAYS: HolidaySettings = { carnaval: true, state: true, cities: ['gravatai'], own: [] }

/** The settings with what an older version didn't store filled in. */
export const holidaySettings = (stored: Partial<HolidaySettings> | undefined): HolidaySettings => ({
  ...DEFAULT_HOLIDAYS,
  ...stored,
  cities: stored?.cities ?? DEFAULT_HOLIDAYS.cities,
  own: stored?.own ?? [],
})

const NATIONAL: [string, string][] = [
  ['01-01', 'Confraternização Universal'],
  ['04-21', 'Tiradentes'],
  ['05-01', 'Dia do Trabalho'],
  ['09-07', 'Independência'],
  ['10-12', 'Nossa Senhora Aparecida'],
  ['11-02', 'Finados'],
  ['11-15', 'Proclamação da República'],
  ['11-20', 'Consciência Negra'],
  ['12-25', 'Natal'],
]

const CITY_DAYS: Record<CityId, [string, string][]> = {
  gravatai: [['08-02', 'Nossa Senhora dos Anjos']],
  'porto-alegre': [['02-02', 'Nossa Senhora dos Navegantes']],
}

/** Every holiday of a year that counts with these settings, by date. */
export function holidaysOf(year: number, settings: HolidaySettings = DEFAULT_HOLIDAYS): Holiday[] {
  const list: Holiday[] = NATIONAL.map(([md, name]) => ({ date: `${year}-${md}`, name, kind: 'nacional' }))
  const sunday = easter(year)
  list.push({ date: shiftDay(sunday, -2), name: 'Sexta-feira Santa', kind: 'nacional' })
  if (settings.carnaval) {
    list.push({ date: shiftDay(sunday, -48), name: 'Carnaval', kind: 'facultativo' })
    list.push({ date: shiftDay(sunday, -47), name: 'Carnaval', kind: 'facultativo' })
  }
  if (settings.state) list.push({ date: `${year}-09-20`, name: 'Revolução Farroupilha', kind: 'estadual' })
  if (settings.cities.length > 0) list.push({ date: shiftDay(sunday, 60), name: 'Corpus Christi', kind: 'municipal' })
  for (const city of settings.cities) for (const [md, name] of CITY_DAYS[city] ?? []) list.push({ date: `${year}-${md}`, name, kind: 'municipal' })
  for (const own of settings.own) {
    const date = /^\d{2}-\d{2}$/.test(own.date) ? `${year}-${own.date}` : own.date
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date.startsWith(`${year}-`)) list.push({ date, name: own.name || 'Feriado', kind: 'seu' })
  }
  // One per day (the first named wins: national before the others), in date order.
  const byDay = new Map<DayKey, Holiday>()
  for (const holiday of list) if (!byDay.has(holiday.date)) byDay.set(holiday.date, holiday)
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * The holidays that count in this app right now: set from the settings when they load or change
 * (`useHolidaySync`), so the repetitions, the reminders and the widget all agree without passing them
 * around. Until then, the defaults.
 */
let current: HolidaySettings = DEFAULT_HOLIDAYS
let cache = new Map<number, Map<DayKey, Holiday>>()

export function setHolidaySettings(settings: HolidaySettings): void {
  if (JSON.stringify(settings) === JSON.stringify(current)) return
  current = settings
  cache = new Map()
}

const yearMap = (year: number, settings: HolidaySettings): Map<DayKey, Holiday> => {
  if (settings !== current) return new Map(holidaysOf(year, settings).map((h) => [h.date, h]))
  let map = cache.get(year)
  if (!map) cache.set(year, (map = new Map(holidaysOf(year, settings).map((h) => [h.date, h]))))
  return map
}

/** The holiday on a day, if there is one. */
export const holidayOn = (day: DayKey, settings: HolidaySettings = current): Holiday | undefined =>
  yearMap(Number(day.slice(0, 4)), settings).get(day)

/** Monday to Friday and no holiday that counts. */
export function isWorkday(day: DayKey, settings: HolidaySettings = current): boolean {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  return weekday !== 0 && weekday !== 6 && !holidayOn(day, settings)
}

/** The day itself when it's a workday, or else the next one (`step` 1) or the one before (-1). */
export function workdayFrom(day: DayKey, step: 1 | -1, settings: HolidaySettings = current): DayKey {
  let found = day
  for (let i = 0; i < 30 && !isWorkday(found, settings); i++) found = shiftDay(found, step)
  return found
}

/** The holidays from one day to another, both included. */
export function holidaysBetween(from: DayKey, to: DayKey, settings: HolidaySettings = current): Holiday[] {
  const result: Holiday[] = []
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++)
    for (const holiday of yearMap(year, settings).values()) if (holiday.date >= from && holiday.date <= to) result.push(holiday)
  return result
}
