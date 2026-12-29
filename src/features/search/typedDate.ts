import type { DayKey, MonthKey } from '../../db/types'
import { daysBetween, shiftDay } from '../../lib/dates'
import { fold } from '../../lib/fold'
import { daysInMonth, monthOf } from '../../lib/months'

/** The page a typed date names. */
export type DatePage = { date: DayKey } | { month: MonthKey }

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

const NEAR = new Map([['anteontem', -2], ['ontem', -1], ['hoje', 0], ['amanha', 1], ['depois de amanha', 2]])

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * The month (1 to 12) a word names. Next to a day or a year three letters are enough ("15 dez", "mar 2026"); alone,
 * the name has to be almost whole: "sete", "nove" and "mar" are words people look for.
 */
function monthNamed(word: string, alone: boolean): number | undefined {
  const at = MONTHS.findIndex((name) => name === word || (word.length >= (alone ? 5 : 3) && name.startsWith(word)))
  return at < 0 ? undefined : at + 1
}

const fullYear = (year: string): number => (year.length === 2 ? 2000 + Number(year) : Number(year))

/** The first year a journal may have a page of: before it, what was typed is a slip ("0206"), not a date. */
const FIRST_YEAR = 1900

const isMonth = (year: number, month: number): boolean => year >= FIRST_YEAR && month >= 1 && month <= 12

const isDay = (year: number, month: number, day: number): boolean => isMonth(year, month) && day >= 1 && day <= daysInMonth(`${year}-${pad(month)}`)

/** A day of the year, in the year given or, without one, the one nearest to today. */
function dayPage(day: number, month: number, year: string | undefined, today: DayKey): DatePage | undefined {
  if (year) return isDay(fullYear(year), month, day) ? { date: `${fullYear(year)}-${pad(month)}-${pad(day)}` } : undefined
  const now = Number(today.slice(0, 4))
  let nearest: DayKey | undefined
  // 29 February has a year only now and then: four on each side always hold one.
  for (let y = now - 4; y <= now + 4; y++) {
    if (!isDay(y, month, day)) continue
    const date = `${y}-${pad(month)}-${pad(day)}`
    if (!nearest || Math.abs(daysBetween(today, date)) < Math.abs(daysBetween(today, nearest))) nearest = date
  }
  return nearest ? { date: nearest } : undefined
}

/** A month, in the year given or, without one, the one nearest to today (as far on both sides: the one that passed). */
function monthPage(month: number, year: string | undefined, today: DayKey): DatePage | undefined {
  const now = Number(today.slice(0, 4))
  if (!isMonth(year ? fullYear(year) : now, month)) return undefined
  if (year) return { month: `${fullYear(year)}-${pad(month)}` }
  const away = (y: number) => Math.abs((y - now) * 12 + month - Number(monthOf(today).slice(5)))
  const nearest = [now - 1, now, now + 1].reduce((best, y) => (away(y) < away(best) ? y : best))
  return { month: `${nearest}-${pad(month)}` }
}

/**
 * The page the query names, when all of it is a date: a day ("15/12", "15/12/2026", "15 de dezembro", "15 dez",
 * "ontem") or a month ("março", "março de 2026", "12/2026"). Without a year, the nearest to today.
 */
export function typedDate(query: string, today: DayKey): DatePage | undefined {
  const text = fold(query).trim().replace(/\s+/g, ' ')
  const near = NEAR.get(text)
  if (near !== undefined) return { date: shiftDay(today, near) }

  const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(text)
  if (iso) return iso[3] ? dayPage(Number(iso[3]), Number(iso[2]), iso[1], today) : monthPage(Number(iso[2]), iso[1], today)

  const monthYear = /^(\d{1,2})\/(\d{4})$/.exec(text)
  if (monthYear) return monthPage(Number(monthYear[1]), monthYear[2], today)

  const numbers = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(text) ?? /^(\d{1,2})[.-](\d{1,2})[.-](\d{4}|\d{2})$/.exec(text)
  if (numbers) return dayPage(Number(numbers[1]), Number(numbers[2]), numbers[3], today)

  const words = /^(?:(\d{1,2})[ºo°]? (?:de )?)?([a-z]{3,})\.?(?:(?: de | ?\/ ?| )(\d{4}|\d{2}))?$/.exec(text)
  if (!words) return undefined
  const [, day, name, year] = words
  const month = monthNamed(name, !day && !year)
  if (!month) return undefined
  return day ? dayPage(Number(day), month, year, today) : monthPage(month, year, today)
}
