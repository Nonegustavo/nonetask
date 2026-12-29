import type { DayKey, Entry, Media, MonthKey } from '../../db/types'
import { daysBetween, formatDay, shiftDay } from '../../lib/dates'
import { fold } from '../../lib/fold'
import { monthLabel, monthOf } from '../../lib/months'
import type { Range } from '../../lib/ranges'
import { linkName, mediaName } from '../attachments/store'
import { REFLECTION_LINE } from '../journal/address'
import { pageOf, type JournalPage } from '../journal/logic'
import { repeatLabel, WEEKDAY_SHORT, weekdayOf } from '../journal/repeat'
import { markWords, phraseAround } from './marking'
import type { Word } from './query'
import { carriedBy, wordsOf, type Carried, type EntryResult, type Found, type PageResult, type Result, type ResultGroup, type SearchIndex } from './search'

/** What the list shows of each group before "mais N", when another comes after it. */
const FIRST = 5
/** How many results show at once, and how many more at each "Mostrar mais". */
export const SHOWN = 100

export type Row = PageResult | Result

export interface Section {
  key: 'pages' | ResultGroup['key']
  rows: Row[]
  /** How many of the group are put away under "mais N". */
  more: number
}

/**
 * The results as the list shows them: the pages, what comes and the collections by their first ones (unless opened, or
 * with nothing after them), and up to `limit` in all. `more`: how many are left for "Mostrar mais".
 */
export function sectionsOf(found: Pick<Found, 'pages' | 'groups'>, open: ReadonlySet<string>, limit: number): { sections: Section[]; more: number } {
  const groups: { key: Section['key']; rows: Row[] }[] = [...(found.pages.length > 0 ? [{ key: 'pages' as const, rows: found.pages }] : []), ...found.groups.map(({ key, results }) => ({ key, rows: results }))]
  const sections: Section[] = []
  let room = limit
  let more = 0
  groups.forEach(({ key, rows }, i) => {
    const short = key === 'pages' || key === 'ahead' || key === 'collections'
    // One left over takes the line that would say so.
    const first = short && !open.has(key) && i < groups.length - 1 && rows.length > FIRST + 1 ? rows.slice(0, FIRST) : rows
    const shown = first.slice(0, room)
    room -= shown.length
    more += first.length - shown.length
    if (shown.length > 0) sections.push({ key, rows: shown, more: shown.length < first.length ? 0 : rows.length - first.length })
  })
  return { sections, more }
}

/** Where a result leads: a page, at a bullet of it or at its reflection; or an attachment in no bullet, to be seen by itself. */
export type Target = { page: JournalPage; line?: string } | { media: Media }

export function targetOf(row: Row): Target {
  switch (row.kind) {
    case 'day':
      return { page: { log: 'daily', date: row.date } }
    case 'month':
      return { page: { log: 'monthly', month: row.month } }
    case 'collection':
      return { page: { log: 'collection', collection: row.collection.id } }
    case 'media':
      return { media: row.media }
    case 'reflection': {
      const { date, month } = row.reflection
      return { page: date ? { log: 'daily', date } : { log: 'monthly', month: month ?? '' }, line: REFLECTION_LINE }
    }
    case 'entry':
      return targetOfEntry(row.entry)
  }
}

export const targetOfEntry = (entry: Entry): Target => ({ page: pageOf(entry), line: entry.id })

/** Something of the list that leads somewhere: a result, or another date of one. */
export interface Stop {
  key: string
  target: Target
}

/** What `open` has for a result whose other dates were opened, and for the ones of which every date was. */
export const datesKey = (key: string): string => `datas:${key}`
export const allDatesKey = (key: string): string => `todas:${key}`

/** The other dates of a result that show, once opened: the next one and the five latest, unless all were asked for. */
export function datesOf({ key, others }: Pick<EntryResult, 'key' | 'others'>, open: ReadonlySet<string>, today: DayKey): { shown: Entry[]; more: number } {
  if (!open.has(datesKey(key))) return { shown: [], more: 0 }
  const most = FIRST + (others[0]?.date && others[0].date > today ? 1 : 0)
  const shown = open.has(allDatesKey(key)) || others.length <= most + 1 ? others : others.slice(0, most)
  return { shown, more: others.length - shown.length }
}

export const stopOfDate = (key: string, entry: Entry): Stop => ({ key: `${key}/${entry.id}`, target: targetOfEntry(entry) })

/** Everything the list shows that leads somewhere, from top to bottom: what the arrows go through on the computer. */
export const stopsOf = (sections: readonly Section[], open: ReadonlySet<string>, today: DayKey): Stop[] =>
  sections.flatMap(({ rows }) =>
    rows.flatMap((row) => [{ key: row.key, target: targetOf(row) }, ...(row.kind === 'entry' ? datesOf(row, open, today).shown.map((entry) => stopOfDate(row.key, entry)) : [])]),
  )

/** What a group is called. A month gone by has its year when it isn't this one's. */
export function sectionTitle(key: Section['key'], today: DayKey): string {
  if (key === 'pages') return 'Páginas'
  if (key === 'ahead') return 'Hoje e adiante'
  if (key === 'collections') return 'Coleções'
  return key.slice(0, 4) === today.slice(0, 4) ? monthLabel(key).replace(/ de \d+$/, '') : monthLabel(key)
}

const weekday = (day: DayKey): string => WEEKDAY_SHORT[weekdayOf(day)]

/** So far from today that the month alone doesn't say which year it is. */
const far = (day: DayKey, today: DayKey): boolean => Math.abs(daysBetween(today, day)) > 300

/** Which day (or which month's list) something is on, in a few letters: "hoje", "sex 18 dez", "18 dez 2025", "do mês", "fev 2027". */
export function shortDate({ date, month }: { date?: DayKey; month?: MonthKey }, today: DayKey): string {
  if (date) {
    if (date === today) return 'hoje'
    if (date === shiftDay(today, 1)) return 'amanhã'
    if (date === shiftDay(today, -1)) return 'ontem'
    return far(date, today) ? formatDay(date, 'd MMM yyyy') : `${weekday(date)} ${formatDay(date, 'd MMM')}`
  }
  if (!month) return ''
  return month === monthOf(today) ? 'do mês' : formatDay(`${month}-01`, 'MMM yyyy')
}

/** The same at the end of a result's line: under its month's title, the day is enough. */
export function rowDate(place: { date?: DayKey; month?: MonthKey }, group: Section['key'], today: DayKey): string {
  if (group === 'collections') return ''
  if (group === 'ahead' || group === 'pages') return place.date && monthOf(place.date) === monthOf(today) && shortDate(place, today).includes(' ') ? dayOnly(place.date) : shortDate(place, today)
  return place.date ? (place.date === shiftDay(today, -1) ? 'ontem' : dayOnly(place.date)) : 'do mês'
}

const dayOnly = (day: DayKey): string => `${weekday(day)} ${Number(day.slice(8))}`

/** The page of a bullet in a few letters, for the list of its dates: the day, the month's list or the collection. */
export const placeOf = (entry: Entry, index: Pick<SearchIndex, 'collectionById'>, today: DayKey): string =>
  entry.log === 'collection' ? (index.collectionById.get(entry.collection ?? '')?.title ?? 'coleção') : shortDate(entry, today)

/** What a page found is called on its line, and what it is, at the end of it. */
export function pageLine(row: PageResult, today: DayKey): { text: string; kind: string } {
  switch (row.kind) {
    case 'day':
      return {
        text: formatDay(row.date, row.date.slice(0, 4) === today.slice(0, 4) ? "EEEE, d 'de' MMMM" : "EEEE, d 'de' MMMM 'de' yyyy"),
        kind: Math.abs(daysBetween(today, row.date)) <= 1 ? shortDate(row, today) : 'dia',
      }
    case 'month':
      return { text: monthLabel(row.month), kind: 'mês' }
    case 'collection':
      return { text: row.collection.title, kind: row.collection.archived ? 'arquivada' : 'coleção' }
    case 'media':
      return { text: mediaName(row.media), kind: MEDIA_KIND[row.media.kind] }
  }
}

/** What is open beside the list is called: "Hoje", "15 de dezembro", "novembro de 2026", a collection's name. */
export function targetName(target: Target, index: Pick<SearchIndex, 'collectionById'>, today: DayKey): string {
  if ('media' in target) return mediaName(target.media)
  const { page } = target
  if (page.log === 'collection') return index.collectionById.get(page.collection)?.title ?? 'Coleção'
  if (page.log !== 'daily') return monthLabel(page.month)
  if (Math.abs(daysBetween(today, page.date)) <= 1) return shortDate(page, today)
  return formatDay(page.date, page.date.slice(0, 4) === today.slice(0, 4) ? "d 'de' MMMM" : "d 'de' MMMM 'de' yyyy")
}

const MEDIA_KIND: Record<Media['kind'], string> = { photo: 'foto', audio: 'áudio', drawing: 'desenho' }

/** What became of a copy of a bullet, in a word: "próxima", "feita", "não feita". Nothing for what has no end (a note, an event that went by). */
export function whatBecame(entry: Pick<Entry, 'type' | 'status' | 'date' | 'month' | 'log' | 'seriesId' | 'repeat'>, today: DayKey): string {
  const { type, status, date } = entry
  const his = type === 'event' ? 'o' : 'a'
  if (status === 'migrated' || status === 'scheduled') return `migrad${his}`
  if (type === 'note') return ''
  if (status === 'done') return `feit${his}`
  if (status === 'cancelled') return `cancelad${his}`
  if (date && date > today) return entry.seriesId || entry.repeat ? `próxim${his}` : ''
  if (type === 'event') return ''
  const past = date ? date < today : entry.log !== 'collection' && !!entry.month && entry.month < monthOf(today)
  return past ? 'não feita' : 'a fazer'
}

/** What is said of a result's other copies: its rule ("toda segunda") and how many more dates have it ("mais 3 datas"). */
export function againLabel({ others, source }: Pick<EntryResult, 'others' | 'source'>): { rule?: string; dates?: string } {
  const rule = source?.repeat && source.date && repeatLabel({ ...source.repeat, shift: undefined, until: undefined }, source.date)
  return {
    ...(rule && { rule: rule.charAt(0).toLowerCase() + rule.slice(1) }),
    ...(others.length > 0 && { dates: `mais ${others.length} ${others.length === 1 ? 'data' : 'datas'}` }),
  }
}

/** A text and what the search found in it. */
export interface Said {
  text: string
  found: Range[]
}

/** A bullet longer than this shows the stretch of it around what was found. */
const LONG = 120

/** What a bullet's attachments are called, for one with no words of its own. */
const attachedNames = (entry: Entry, index: Pick<SearchIndex, 'mediaById' | 'collectionById'>): string =>
  (entry.attach ?? [])
    .map((attachment) => {
      if (attachment.kind === 'link') return linkName(attachment)
      if (attachment.kind === 'day') return formatDay(attachment.date, 'dd/MM')
      if (attachment.kind === 'collection') return index.collectionById.get(attachment.id)?.title ?? 'coleção'
      const media = index.mediaById.get(attachment.id)
      return media && !media.gone ? mediaName(media) : 'anexo apagado'
    })
    .join(', ')

/** A bullet's line in the list: its text (as it is written, formatting and all) with the words found, counted on what reads. */
export function textOf(entry: Entry, words: readonly Word[], index: Pick<SearchIndex, 'mediaById' | 'collectionById'>): Said {
  const plain = wordsOf(entry)
  if (plain.length > LONG) return phraseAround(plain, words)
  const text = plain.trim() ? entry.text : attachedNames(entry, index)
  return { text, found: markWords(plain.trim() ? plain : text, words) }
}

/** What a bullet carries that has the words its own text doesn't: what is shown under it, so it can be told why it was found. */
export function carriedWith(entry: Entry, words: readonly Word[], index: Pick<SearchIndex, 'mediaById'>): Carried[] {
  const own = fold(wordsOf(entry))
  const missing = words.filter((word) => !word.tag && !own.includes(word.text) && !(word.starts && entry.time?.startsWith(word.starts)))
  if (missing.length === 0) return []
  const carried = carriedBy(entry, index.mediaById)
  return [...new Set(missing.map((word) => carried.find(({ text }) => fold(text).includes(word.text))))].filter((c) => c !== undefined)
}

/** A small line under a result, with what helps to recognise it. `in`: what says it, when it isn't the bullet itself. */
export interface Under extends Said {
  in?: Carried['in']
}

export function underOf(row: Row, words: readonly Word[], index: Pick<SearchIndex, 'byId' | 'collectionById' | 'mediaById'>): Under[] {
  if (row.kind === 'reflection') return [{ text: row.reflection.date ? 'reflexão do dia' : 'reflexão do mês', found: [] }]
  if (row.kind === 'collection') {
    if (!row.habit) return []
    const text = `hábito: ${row.habit}`
    const before = text.length - row.habit.length
    return [{ text, found: markWords(row.habit, words).map(({ from, to }) => ({ from: from + before, to: to + before })) }]
  }
  if (row.kind === 'media') {
    const { name = '', transcript = '', kind } = row.media
    return transcript && words.some((word) => !fold(name).includes(word.text)) ? [{ in: kind, ...phraseAround(transcript, words) }] : []
  }
  if (row.kind !== 'entry') return []
  const { entry } = row
  const inside = insideOf(entry, index)
  const names = wordsOf(entry).trim() ? '' : attachedNames(entry, index)
  return [
    ...(inside ? [{ text: inside, found: [] }] : []),
    ...carriedWith(entry, words, index)
      .filter(({ text }) => !names.includes(text))
      .map((carried) => ({ in: carried.in, ...phraseAround(carried.text, words) })),
  ]
}

/** Where a bullet sits, when its date doesn't say it all: the bullet it hangs under and its collection. */
export function insideOf(entry: Entry, index: Pick<SearchIndex, 'byId' | 'collectionById'>): string | undefined {
  const parent = entry.parentId ? index.byId.get(entry.parentId) : undefined
  const names = [parent && !parent.deleted ? wordsOf(parent).trim() : '', entry.log === 'collection' ? (index.collectionById.get(entry.collection ?? '')?.title ?? '') : ''].filter(Boolean)
  return names.length > 0 ? `em ${names.join(', ')}` : undefined
}
