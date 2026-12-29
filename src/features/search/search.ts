import type { Collection, DayKey, Entry, Media, MonthKey, Reflection } from '../../db/types'
import { dayRange, shiftDay } from '../../lib/dates'
import { fold } from '../../lib/fold'
import type { HolidaySettings } from '../../lib/holidays'
import { monthOf } from '../../lib/months'
import { indexOrder } from '../collections/store'
import { plainText } from '../journal/inline'
import { fallsOn, instanceId, repeatCopy, repeats, seriesTemplate, writtenIds } from '../journal/repeat'
import { tagsOf } from '../journal/tags'
import { hasFilters, periodDays, sieve, type Filters } from './filters'
import { readWords, typingTag, type Word } from './query'
import { typedDate } from './typedDate'
import { likely, mayBeWrong, type Known } from './typo'

/** Everything the search reads, as it is stored (the deleted rows too: a day taken off a repetition doesn't come back). */
export interface SearchRows {
  entries: Entry[]
  reflections: Reflection[]
  collections: Collection[]
  media: Media[]
  holidays?: HolidaySettings
}

/** What something is found by. */
interface Doc {
  /** Its words, folded, one text per line (its own, then what is attached to it). */
  text: string
  tags: readonly string[]
  time?: string
}

interface EntryDoc extends Doc {
  entry: Entry
  /** The same for every copy of a bullet: migrated from page to page, or on each day it repeats. */
  family: string
}

/** The rows ready to be searched, made once each time they change. */
export interface SearchIndex {
  entries: EntryDoc[]
  reflections: (Doc & { reflection: Reflection })[]
  /** In the order of the index, the archived ones last. */
  collections: (Doc & { collection: Collection })[]
  /** The attachments with a name (or words said) that no bullet has. */
  loose: (Doc & { media: Media })[]
  /** The first bullet of each repetition still running, by its family, found by what its next days will say. */
  series: Map<string, EntryDoc[]>
  byId: ReadonlyMap<string, Entry>
  collectionById: ReadonlyMap<string, Collection>
  mediaById: ReadonlyMap<string, Media>
  rows: SearchRows
  written: ReadonlySet<string>
  /** Worked out when first needed. */
  coming: Map<string, Entry | undefined>
  days: Map<DayKey, DayKey[]>
  known?: { words: Map<string, Known>; tags: Map<string, Known> }
}

const NO_TAGS: readonly string[] = []
const tagsIn = (text: string): readonly string[] => (text.includes('#') ? tagsOf(text) : NO_TAGS)

/** The words of a bullet, without the symbols of its formatting. */
export const wordsOf = (entry: Pick<Entry, 'text'>): string => (/[*_]/.test(entry.text) ? plainText(entry.text) : entry.text)

/** A link's address as people read it: without https:// and www., with its accents. */
export function readableUrl(url: string): string {
  const short = url.replace(/^[a-z]+:\/\/(www\.)?/i, '').replace(/\/$/, '')
  try {
    return decodeURI(short)
  } catch {
    return short
  }
}

/** What a bullet carries that isn't in its own words, one text for each: where it says it, and the text. */
export interface Carried {
  in: 'link' | Media['kind'] | 'note'
  text: string
}

export function carriedBy(entry: Entry, media: ReadonlyMap<string, Media>): Carried[] {
  const carried: Carried[] = []
  for (const attachment of entry.attach ?? []) {
    if (attachment.kind === 'link') {
      if (attachment.label) carried.push({ in: 'link', text: attachment.label })
      carried.push({ in: 'link', text: readableUrl(attachment.url) })
    } else if (attachment.kind === 'media') {
      const file = media.get(attachment.id)
      if (!file || file.deleted || file.gone) continue
      if (file.name) carried.push({ in: file.kind, text: file.name })
      if (file.transcript) carried.push({ in: file.kind, text: file.transcript })
    }
  }
  // The title of the old NoneNote note a bullet came from: it is still kept with the bullet.
  if (entry.note?.title) carried.push({ in: 'note', text: entry.note.title })
  return carried
}

const SERIES_DAY = /~\d{4}-\d{2}-\d{2}$/

/** Which thing each bullet is a copy of: the first bullet of its migrations, or of its repetition. */
function familyFinder(byId: ReadonlyMap<string, Entry>): (entry: Entry) => string {
  const known = new Map<string, string>()
  const find = (entry: Entry, depth: number): string => {
    const already = known.get(entry.id)
    if (already) return already
    const from = entry.seriesId ?? entry.originId
    let family = entry.id
    if (from && from !== entry.id && depth < 20) {
      const first = byId.get(from) ?? byId.get(from.replace(SERIES_DAY, ''))
      family = first ? find(first, depth + 1) : from.replace(SERIES_DAY, '')
    }
    known.set(entry.id, family)
    return family
  }
  return (entry) => find(entry, 0)
}

export function buildIndex(rows: SearchRows): SearchIndex {
  const byId = new Map(rows.entries.map((entry) => [entry.id, entry]))
  const mediaById = new Map(rows.media.map((media) => [media.id, media]))
  const collections = indexOrder(rows.collections)
  const collectionById = new Map(collections.map((collection) => [collection.id, collection]))
  const familyOf = familyFinder(byId)

  const used = new Set<string>()
  const entries: EntryDoc[] = []
  const series = new Map<string, EntryDoc[]>()
  for (const entry of rows.entries) {
    if (repeats(entry)) {
      const next = seriesTemplate(entry)
      const text = wordsOf(next)
      const family = familyOf(entry)
      const doc = { entry, family, text: fold([text, next.note?.title].filter(Boolean).join('\n')), tags: tagsIn(text), time: next.time }
      series.set(family, [...(series.get(family) ?? []), doc])
    }
    if (entry.deleted) continue
    if (entry.log === 'daily' ? !entry.date : entry.log === 'collection' ? !collectionById.has(entry.collection ?? '') : !entry.month) continue
    for (const attachment of entry.attach ?? []) if (attachment.kind === 'media') used.add(attachment.id)
    const text = wordsOf(entry)
    const carried = entry.attach || entry.note ? carriedBy(entry, mediaById).map((c) => c.text) : []
    entries.push({ entry, family: familyOf(entry), text: fold([text, ...carried].join('\n')), tags: tagsIn(text), time: entry.time })
  }

  return {
    entries,
    series,
    reflections: rows.reflections
      .filter((reflection) => !reflection.deleted && reflection.text.trim() && (reflection.date || reflection.month))
      .map((reflection) => ({ reflection, text: fold(reflection.text), tags: tagsIn(reflection.text) })),
    collections: [...collections.filter((c) => !c.archived), ...collections.filter((c) => c.archived)].map((collection) => ({
      collection,
      text: fold([collection.title, ...(collection.habits ?? []).map((habit) => habit.name)].join('\n')),
      tags: tagsIn(collection.title),
    })),
    loose: rows.media
      .filter((media) => !media.deleted && !media.gone && !used.has(media.id) && (media.name || media.transcript))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((media) => ({ media, text: fold([media.name, media.transcript].filter(Boolean).join('\n')), tags: NO_TAGS })),
    byId,
    collectionById,
    mediaById,
    rows,
    written: writtenIds(rows.entries),
    coming: new Map(),
    days: new Map(),
  }
}

/** Whether something has a word: written in it (or in what it carries), its tag, or its time. */
function has(doc: Doc, word: Word): boolean {
  if (word.tag) return doc.tags.includes(word.text)
  return doc.text.includes(word.text) || (!!word.starts && !!doc.time && doc.time.startsWith(word.starts))
}

const hasAll = (doc: Doc, words: readonly Word[]): boolean => words.every((word) => has(doc, word))

/** How far ahead the next day of a repetition is looked for: one that comes once a year is never further. */
const REACH = 400

/** The first day from `from` on that a repetition falls on and that isn't written yet, as the bullet it will be. */
function nextCopy(index: SearchIndex, source: Entry, from: DayKey): Entry | undefined {
  const key = `${source.id}|${from}`
  if (index.coming.has(key)) return index.coming.get(key)
  let days = index.days.get(from)
  if (!days) index.days.set(from, (days = dayRange(from, shiftDay(from, REACH))))
  const until = source.repeat?.until
  const day = until && until < from ? undefined : days.find((d) => fallsOn(source, d, index.rows.holidays) && !index.written.has(instanceId(source.id, d)))
  // After everything written on that day, where it will be written.
  const copy: Entry | undefined = day ? { ...repeatCopy(source, day, 1_000_000), updatedAt: 0, deleted: 0, dirty: 0 } : undefined
  index.coming.set(key, copy)
  return copy
}

/** Whether the copy is only the mark left where a bullet was taken to another page. */
const moved = (entry: Entry): boolean => entry.status === 'migrated' || entry.status === 'scheduled'

/**
 * The copy of a bullet that says how it stands now. One that repeats: today's, or the nearest ahead, or else the last
 * one gone by. One that was migrated: the last page it went to.
 */
export function mostCurrent(copies: readonly Entry[], today: DayKey): Entry | undefined {
  const repeating = copies.some((copy) => copy.seriesId || copy.repeat)
  const month = monthOf(today)
  /** 0 from today on (the nearest first), 1 in a collection, 2 gone by (the latest first). */
  const time = (e: Entry): [number, string] =>
    e.log === 'collection' ? [1, ''] : e.date ? [e.date >= today ? 0 : 2, e.date] : [(e.month ?? '') >= month ? 0 : 2, e.month === month ? `${today}~` : `${e.month}-00`]
  const before = (a: Entry, b: Entry): number => {
    if (moved(a) !== moved(b)) return moved(a) ? 1 : -1
    if (repeating) {
      const [when, day] = time(a)
      const [whenB, dayB] = time(b)
      if (when !== whenB) return when - whenB
      if (day !== dayB) return when === 0 ? day.localeCompare(dayB) : dayB.localeCompare(day)
    }
    return b.migrationCount - a.migrationCount || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)
  }
  return copies.reduce<Entry | undefined>((best, copy) => (!best || before(copy, best) < 0 ? copy : best), undefined)
}

export interface EntryResult {
  kind: 'entry'
  /** The thing it is, for the list to know it again. */
  key: string
  /** The copy that says how it stands now. It may be a day of a repetition not written yet (`updatedAt: 0`). */
  entry: Entry
  /** Its other copies that have the words: the next day it repeats on first, then from the latest back. */
  others: Entry[]
  /** The first bullet of its repetition, while it runs. */
  source?: Entry
}

export interface ReflectionResult {
  kind: 'reflection'
  key: string
  reflection: Reflection
}

export type Result = EntryResult | ReflectionResult

/** The results of a stretch of the journal: today and what comes, the collections, or a month gone by. */
export interface ResultGroup {
  key: 'ahead' | 'collections' | MonthKey
  results: Result[]
}

/** A page found by its name (or its date), or an attachment in no bullet. */
export type PageResult =
  | { kind: 'day'; key: string; date: DayKey }
  | { kind: 'month'; key: string; month: MonthKey }
  /** `habit`: the tracker's habit that has the words, when its title doesn't. */
  | { kind: 'collection'; key: string; collection: Collection; habit?: string }
  | { kind: 'media'; key: string; media: Media }

export interface Found {
  pages: PageResult[]
  groups: ResultGroup[]
  /** How many there are, and how many there would be without the filters. */
  count: number
  unfiltered: number
  /** Which copy shows for each thing, to be given back as `kept` while the words and the filters stay the same. */
  shown: ReadonlyMap<string, string>
}

const NOTHING: Found = { pages: [], groups: [], count: 0, unfiltered: 0, shown: new Map() }

/** Where a result sits: in which group, and in what order there. */
interface Spot {
  group: ResultGroup['key']
  day: string
  rank: number
  path: number[]
}

/** The places of a bullet and of the ones it hangs under, from the page's first level down: what orders a page's lines. */
function pathOf(entry: Entry, byId: ReadonlyMap<string, Entry>): number[] {
  const path = [entry.order]
  let up = entry.parentId ? byId.get(entry.parentId) : undefined
  while (up && !up.deleted && path.length < 20) {
    path.unshift(up.order)
    up = up.parentId ? byId.get(up.parentId) : undefined
  }
  return path
}

const byPath = (a: number[], b: number[]): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}

function spotOf(result: Result, today: DayKey, index: SearchIndex, places: ReadonlyMap<string, number>): Spot {
  const note = result.kind === 'reflection' ? 1 : 0
  const { date, month } = result.kind === 'entry' ? result.entry : result.reflection
  const path = result.kind === 'entry' ? pathOf(result.entry, index.byId) : []
  if (result.kind === 'entry' && result.entry.log === 'collection')
    return { group: 'collections', day: String(places.get(result.entry.collection ?? '') ?? 0).padStart(6, '0'), rank: 0, path }
  if (date) return date >= today ? { group: 'ahead', day: date, rank: note, path } : { group: monthOf(date), day: date, rank: note, path }
  // This month's list comes right after today; a month ahead's, before its days; a month gone by's, on top of it.
  const now = monthOf(today)
  if (month === now) return { group: 'ahead', day: today, rank: 2 + note, path }
  return month! > now ? { group: 'ahead', day: `${month}-00`, rank: note, path } : { group: month!, day: `${month}-99`, rank: note, path }
}

function pagesNamed(index: SearchIndex, query: string, words: readonly Word[], today: DayKey): PageResult[] {
  const pages: PageResult[] = []
  const dated = typedDate(query, today)
  if (dated) pages.push('date' in dated ? { kind: 'day', key: `day:${dated.date}`, date: dated.date } : { kind: 'month', key: `month:${dated.month}`, month: dated.month })
  if (words.length === 0) return pages
  const byHabit: PageResult[] = []
  for (const doc of index.collections) {
    if (!hasAll(doc, words)) continue
    const { collection } = doc
    const title = { text: fold(collection.title), tags: doc.tags }
    const habit = hasAll(title, words) ? undefined : collection.habits?.find((h) => words.some((word) => !word.tag && !title.text.includes(word.text) && fold(h.name).includes(word.text)))?.name
    ;(habit ? byHabit : pages).push({ kind: 'collection', key: `collection:${collection.id}`, collection, ...(habit && { habit }) })
  }
  pages.push(...byHabit)
  for (const doc of index.loose) if (hasAll(doc, words)) pages.push({ kind: 'media', key: `media:${doc.media.id}`, media: doc.media })
  return pages
}

/**
 * What has every word of the query and passes the filters (either alone is enough to ask): the pages with that name,
 * then today and what comes (the nearest first), the collections, and the months gone by (the latest first). A
 * bullet copied from page to page, or that repeats, is one result, by the copy that says how it stands now.
 * `kept`: the copies shown until now, which neither leave the list nor change place while what is asked is the same
 * (a task concluded in a list of open ones).
 */
export function find(index: SearchIndex, query: string, filters: Filters, today: DayKey, kept?: ReadonlyMap<string, string>, words: readonly Word[] = readWords(query)): Found {
  const filtered = hasFilters(filters)
  if (words.length === 0 && !filtered) return NOTHING

  const copies = new Map<string, Entry[]>()
  const add = (family: string, entry: Entry) => {
    const rows = copies.get(family)
    if (rows) rows.push(entry)
    else copies.set(family, [entry])
  }
  for (const doc of index.entries) {
    // What was put away only comes when it is called by its words.
    if (words.length === 0 && doc.entry.log === 'collection' && index.collectionById.get(doc.entry.collection!)?.archived) continue
    if (hasAll(doc, words)) add(doc.family, doc.entry)
  }
  // A repetition's next day: from today or, asked for a period ahead, from its first day.
  const start = filters.period && periodDays(filters.period, today).from
  const from = start && start > today ? start : today
  for (const docs of index.series.values())
    for (const doc of docs) {
      const next = hasAll(doc, words) ? nextCopy(index, doc.entry, from) : undefined
      if (next) add(doc.family, next)
    }

  const pass = sieve(filters, today)
  const alive = (id: string | undefined): Entry | undefined => {
    const entry = id ? index.byId.get(id) : undefined
    return entry && !entry.deleted ? entry : undefined
  }
  const results: Result[] = []
  const shown = new Map<string, string>()
  const show = (family: string, rows: Entry[]) => {
    const id = kept?.get(family)
    const entry = (id && (rows.find((row) => row.id === id) ?? alive(id))) || mostCurrent(filtered ? rows.filter(pass.entry) : rows, today)
    if (!entry) return
    const sources = index.series.get(family)?.map((doc) => doc.entry) ?? []
    results.push({ kind: 'entry', key: family, entry, others: othersOf(index, rows, entry, sources, today), ...(sources.length > 0 && { source: sources[0] }) })
    shown.set(family, entry.id)
  }
  for (const [family, rows] of copies) show(family, rows)
  let reflections = 0
  for (const doc of index.reflections) {
    const { reflection } = doc
    const key = `reflection:${reflection.id}`
    const written = hasAll(doc, words)
    if (written) reflections++
    if (!(written && pass.reflection(reflection)) && !kept?.has(key)) continue
    results.push({ kind: 'reflection', key, reflection })
    shown.set(key, reflection.id)
  }
  // Changed on its page since it was found, and without the words now: it stays until what is asked changes.
  for (const family of kept?.keys() ?? []) if (!shown.has(family) && alive(kept!.get(family))) show(family, [])

  const places = new Map(index.collections.map(({ collection }, i) => [collection.id, i]))
  const spots = new Map(results.map((result) => [result, spotOf(result, today, index, places)]))
  const groups = new Map<ResultGroup['key'], Result[]>()
  for (const result of results) {
    const { group } = spots.get(result)!
    const list = groups.get(group)
    if (list) list.push(result)
    else groups.set(group, [result])
  }
  for (const [key, group] of groups) {
    const back = key === 'ahead' || key === 'collections' ? 1 : -1
    group.sort((a, b) => {
      const x = spots.get(a)!
      const y = spots.get(b)!
      return (x.day === y.day ? 0 : x.day < y.day ? -back : back) || x.rank - y.rank || byPath(x.path, y.path)
    })
  }
  const order = (key: string) => (key === 'ahead' ? 0 : key === 'collections' ? 1 : 2)
  const pages = filtered ? [] : pagesNamed(index, query, words, today)
  return {
    pages,
    groups: [...groups].map(([key, group]) => ({ key, results: group })).sort((a, b) => order(a.key) - order(b.key) || b.key.localeCompare(a.key)),
    count: pages.length + results.length,
    unfiltered: copies.size + reflections + (filtered && words.length > 0 ? pagesNamed(index, query, words, today).length : pages.length),
    shown,
  }
}

/** The other copies of a result, for "mais 3 datas": the next day ahead, when it repeats, then the ones gone by, the latest first. */
function othersOf(index: SearchIndex, rows: Entry[], entry: Entry, sources: Entry[], today: DayKey): Entry[] {
  const ahead = (row: Entry) => !!row.seriesId && !!row.date && row.date > today
  const rest = rows
    .filter((row) => row.id !== entry.id && !ahead(row))
    .sort((a, b) => b.migrationCount - a.migrationCount || (b.date ?? b.month ?? '').localeCompare(a.date ?? a.month ?? '') || b.updatedAt - a.updatedAt)
  if (entry.date && entry.date > today) return rest
  const coming = [...rows.filter(ahead), ...sources.map((source) => nextCopy(index, source, shiftDay(today, 1)))].filter((row) => row !== undefined && row.id !== entry.id)
  const next = coming.reduce<Entry | undefined>((best, row) => (!best || row!.date! < best.date! ? row : best), undefined)
  return next ? [next, ...rest] : rest
}

export interface TagCount {
  /** Folded, as the search compares it. */
  tag: string
  count: number
}

/** The tags in use, the most used first, each with how many results it finds. With `start`, only the ones that start with it. */
export function tagsInUse(index: SearchIndex, start = ''): TagCount[] {
  const found = new Map<string, Set<string>>()
  const add = (tags: readonly string[], key: string) => {
    for (const tag of tags) if (tag.startsWith(start)) found.set(tag, (found.get(tag) ?? new Set()).add(key))
  }
  for (const doc of index.entries) add(doc.tags, doc.family)
  for (const doc of index.reflections) add(doc.tags, `reflection:${doc.reflection.id}`)
  for (const doc of index.collections) add(doc.tags, `collection:${doc.collection.id}`)
  return [...found].map(([tag, keys]) => ({ tag, count: keys.size })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'pt-BR'))
}

/** Every word written, and every tag, for guessing which one a word with a letter wrong is. */
function knownWords(index: SearchIndex): { words: Map<string, Known>; tags: Map<string, Known> } {
  if (index.known) return index.known
  const words = new Map<string, Known>()
  const read = (text: string | undefined) => {
    for (const word of text?.match(/[\p{L}\p{N}]+/gu) ?? []) {
      const folded = fold(word)
      const known = words.get(folded)
      if (known) known.count++
      else words.set(folded, { word: word.toLowerCase(), count: 1 })
    }
  }
  for (const { entry } of index.entries) {
    read(wordsOf(entry))
    if (entry.attach || entry.note) for (const { text } of carriedBy(entry, index.mediaById)) read(text)
  }
  for (const { reflection } of index.reflections) read(reflection.text)
  for (const { collection } of index.collections) for (const text of [collection.title, ...(collection.habits ?? []).map((habit) => habit.name)]) read(text)
  for (const { media } of index.loose) for (const text of [media.name, media.transcript]) read(text)
  index.known = { words, tags: new Map(tagsInUse(index).map(({ tag, count }) => [tag, { word: tag, count }])) }
  return index.known
}

export interface Correction {
  words: Word[]
  /** The words nothing has, as they were typed, and the ones used in their place, as they are written. */
  typed: string[]
  used: string[]
}

/** How many of the likely words are tried before giving up. */
const TRIES = 8

/**
 * For a query that finds nothing: the same words with the ones nowhere to be found changed to one a single letter away
 * ("dentsita" → "dentista"). Undefined when every word exists, when no other is that near, or when it still finds nothing.
 */
export function corrected(index: SearchIndex, query: string): Correction | undefined {
  const words = readWords(query)
  const docs: Doc[] = [...index.entries, ...[...index.series.values()].flat(), ...index.reflections, ...index.collections, ...index.loose]
  const wrong = words.filter((word) => !word.starts && mayBeWrong(word.text) && !docs.some((doc) => has(doc, word)))
  if (wrong.length === 0) return undefined
  const known = knownWords(index)
  const guesses = wrong.map((word) => likely(word.text, word.tag ? known.tags : known.words))
  if (guesses.some((guess) => guess.length === 0)) return undefined
  // One word wrong: each guess in turn, until one is found along with the other words. More than one: the first guess of each.
  for (let i = 0; i < (wrong.length > 1 ? 1 : Math.min(TRIES, guesses[0].length)); i++) {
    const instead = new Map(wrong.map((word, w) => [word, guesses[w][i]]))
    const next = words.map((word) => (instead.has(word) ? { ...word, text: instead.get(word)! } : word))
    if (!docs.some((doc) => hasAll(doc, next))) continue
    const written = (word: Word) => (word.tag ? `#${instead.get(word)}` : (known.words.get(instead.get(word)!)?.word ?? instead.get(word)!))
    return { words: next, typed: wrong.map((word) => (word.tag ? `#${word.text}` : typedAs(query, word))), used: wrong.map(written) }
  }
  return undefined
}

/** A word as it was typed, with its accents. */
const typedAs = (query: string, word: Word): string => query.split(/\s+/).find((typed) => fold(typed).includes(word.text)) ?? word.text

export interface Look extends Found {
  /** The words the results were found by: the ones typed, or the ones used in their place. */
  words: readonly Word[]
  correction?: Correction
  /** The tags that start with what is being typed after a #, for one to be picked instead of written whole. */
  tags: TagCount[]
}

/** What the search screen shows for what is asked: `find`, with one letter wrong allowed only when the words as typed find nothing. */
export function look(index: SearchIndex, query: string, filters: Filters, today: DayKey, kept?: ReadonlyMap<string, string>): Look {
  const words = readWords(query)
  const typing = typingTag(query)
  const tags = typing === undefined ? [] : tagsInUse(index, typing).filter(({ tag }) => tag !== typing)
  const found = find(index, query, filters, today, kept, words)
  if (words.length === 0 || found.unfiltered > 0 || tags.length > 0) return { ...found, words, tags }
  const correction = corrected(index, query)
  if (!correction) return { ...found, words, tags }
  return { ...find(index, '', filters, today, kept, correction.words), words: correction.words, correction, tags }
}
