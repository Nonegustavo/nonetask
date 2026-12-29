import type { Attachment, DayKey, Entry, EntryLog, EntryStatus, EntryType, MonthKey, Place } from '../../db/types'
import { monthOf, shiftMonth } from '../../lib/months'
import { firstGrapheme } from './marks'

/** A page of the journal: one day, one month's task list, one month of the future log, or a collection. */
export type JournalPage =
  | { log: 'daily'; date: DayKey }
  | { log: 'monthly'; month: MonthKey }
  | { log: 'future'; month: MonthKey }
  | { log: 'collection'; collection: string }

/** A page told apart from every other one, for keys and caches. */
export const pageKey = (page: JournalPage): string =>
  page.log === 'daily' ? `d:${page.date}` : page.log === 'collection' ? `c:${page.collection}` : `m:${page.month}`

/** What one line of rapid logging says. */
export interface QuickEntry {
  type: EntryType
  text: string
  priority?: boolean
  inspiration?: boolean
  /** Other signifiers, by symbol. */
  marks?: string[]
  time?: string
  /** What the new line carries attached (a bullet can be only that). */
  attach?: Attachment[]
}

const SIGNS: Record<string, Partial<QuickEntry>> = {
  '.': { type: 'task' },
  '•': { type: 'task' },
  o: { type: 'event' },
  '○': { type: 'event' },
  '◦': { type: 'event' },
  '-': { type: 'note' },
  '–': { type: 'note' },
  '—': { type: 'note' },
  '*': { priority: true },
  '!': { inspiration: true },
}

const TIME = /^(\d{1,2})(?::(\d{2})|h(\d{2})?)(?=\s|$)/i

/**
 * Reads a line of rapid logging: signs at the start (". " tarefa, "o " evento, "- " nota, "* " prioridade,
 * "! " inspiração), then an optional time ("14:30", "9h", "9h30"), then the text. Without a sign, it's
 * `defaultType` (the kind picked beside the field; a task unless said otherwise). Each sign is followed by a space, so "-5 kg" or "ok" stay plain text.
 */
export function parseQuick(
  input: string,
  defaultType: EntryType = 'task',
  extraMarks: readonly string[] = [],
  /** Whether to read the signs at the start, and the time: the line being written has its own squares for them. */
  read: { signs?: boolean; time?: boolean } = {},
): QuickEntry | undefined {
  let rest = input.trim()
  const entry: QuickEntry = { type: defaultType, text: '' }
  let typed = false
  for (;;) {
    if (read.signs === false) break
    const first = firstGrapheme(rest)
    const sign: Partial<QuickEntry> | undefined = SIGNS[first] ?? (extraMarks.includes(first) ? { marks: [first] } : undefined)
    // `o` must stand alone ("o médico"), and every sign needs the space after it (or ends the line).
    if (!sign || (rest.length > first.length && !/\s/.test(rest[first.length]))) break
    // One kind per bullet: in "- o pneu", the o is the note's first word.
    if (sign.type && typed) break
    typed ||= sign.type !== undefined
    const marks = sign.marks ? [...new Set([...(entry.marks ?? []), ...sign.marks])] : entry.marks
    Object.assign(entry, sign, marks && { marks })
    rest = rest.slice(first.length).trimStart()
  }
  const time = read.time === false ? null : TIME.exec(rest)
  if (time) {
    const hours = Number(time[1])
    const minutes = Number(time[2] ?? time[3] ?? 0)
    if (hours < 24 && minutes < 60) {
      entry.time = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
      rest = rest.slice(time[0].length).trimStart()
    }
  }
  entry.text = rest
  return entry.text ? entry : undefined
}

/** The order the kind beside the writing line goes through, one tap at a time. */
export const TYPE_CYCLE: EntryType[] = ['task', 'event', 'note']

export const nextType = (type: EntryType): EntryType => TYPE_CYCLE[(TYPE_CYCLE.indexOf(type) + 1) % TYPE_CYCLE.length]

/**
 * The line without the sign of its kind ("o 14h Dentista" → "14h Dentista"), keeping * and !: picking
 * the kind beside the field replaces the one typed.
 */
export function stripTypeSign(input: string, extraMarks: readonly string[] = []): string {
  let rest = input.trimStart()
  let kept = ''
  for (;;) {
    const first = firstGrapheme(rest)
    const sign = SIGNS[first] ?? (extraMarks.includes(first) ? {} : undefined)
    if (!sign || (rest.length > first.length && !/\s/.test(rest[first.length]))) return input
    if (sign.type) return kept + rest.slice(first.length).trimStart()
    kept += `${first} `
    rest = rest.slice(first.length).trimStart()
  }
}

/**
 * The signs typed at the start of a line, once each is followed by its space ("- ", "* o "): they go to
 * their squares (the kind to the bullet's square, * ! and the others to the square before it) and leave
 * the text. `kind: false` leaves a sign of kind where it is (the line already took one: in "- o pneu",
 * the o is the note's first word). Undefined when nothing at the start is a sign yet.
 */
export function leadingSigns(
  input: string,
  extraMarks: readonly string[] = [],
  kind = true,
): { type?: EntryType; marks: string[]; rest: string } | undefined {
  let rest = input.trimStart()
  let type: EntryType | undefined
  const marks: string[] = []
  let found = false
  for (;;) {
    const first = firstGrapheme(rest)
    const sign: Partial<QuickEntry> | undefined = SIGNS[first] ?? (extraMarks.includes(first) ? { marks: [first] } : undefined)
    // Only a sign with its space after it: "o" could still become "ontem".
    if (!sign || rest.length <= first.length || !/\s/.test(rest[first.length])) break
    if (sign.type && (type || !kind)) break
    if (sign.type) type = sign.type
    if (sign.priority) marks.push('*')
    if (sign.inspiration) marks.push('!')
    if (sign.marks) marks.push(...sign.marks)
    found = true
    rest = rest.slice(first.length + 1)
  }
  return found ? { ...(type && { type }), marks: [...new Set(marks)], rest: rest.trimStart() } : undefined
}

/** The sign drawn in front of a bullet. */
export function bulletSign(entry: Pick<Entry, 'type' | 'status'>): string {
  // The event's hollow dot, the size of the task's; crossed once it happened.
  if (entry.type === 'event') return entry.status === 'done' ? '⊗' : '◦'
  if (entry.type === 'note') return '–'
  switch (entry.status) {
    case 'done':
      return '×'
    case 'migrated':
      return '>'
    case 'scheduled':
      return '<'
    default:
      return '•'
  }
}

/**
 * Whether a bullet belongs on a page. What the older future log kept for a month is part of that
 * month's list: the months ahead are just the lists of those months now.
 */
export function isOn(entry: Entry, page: JournalPage): boolean {
  if (entry.deleted) return false
  if (page.log === 'daily') return entry.log === 'daily' && entry.date === page.date
  if (page.log === 'collection') return entry.log === 'collection' && entry.collection === page.collection
  return (entry.log === 'monthly' || entry.log === 'future') && entry.month === page.month
}

/** Where a new bullet on a page is stored: a month ahead is that month's own list. */
export function placeOf(page: JournalPage): Pick<Entry, 'log' | 'date' | 'month' | 'collection'> {
  if (page.log === 'daily') return { log: 'daily', date: page.date }
  if (page.log === 'collection') return { log: 'collection', collection: page.collection }
  return { log: 'monthly', month: page.month }
}

/** The page a bullet is on (what the older future log kept is on its month's list). */
export function pageOf(entry: Pick<Entry, 'log' | 'date' | 'month' | 'collection'>): JournalPage {
  if (entry.log === 'daily') return { log: 'daily', date: entry.date ?? '' }
  if (entry.log === 'collection') return { log: 'collection', collection: entry.collection ?? '' }
  return { log: 'monthly', month: entry.month ?? '' }
}

/** A bullet in the order a page shows it, with how deep it hangs. */
export interface Line {
  entry: Entry
  depth: number
}

export const byOrder = (a: Entry, b: Entry) => a.order - b.order || a.updatedAt - b.updatedAt || a.id.localeCompare(b.id)

/**
 * A page's bullets as lines: each one after its parent, children in their order. A bullet whose parent
 * isn't on the page (deleted, or migrated away) shows at the top level.
 */
export function pageLines(entries: Entry[]): Line[] {
  const ids = new Set(entries.map((e) => e.id))
  const children = new Map<string | undefined, Entry[]>()
  for (const entry of entries) {
    const parent = entry.parentId && ids.has(entry.parentId) && entry.parentId !== entry.id ? entry.parentId : undefined
    children.set(parent, [...(children.get(parent) ?? []), entry])
  }
  const lines: Line[] = []
  const seen = new Set<string>()
  const walk = (parent: string | undefined, depth: number) => {
    for (const entry of (children.get(parent) ?? []).sort(byOrder)) {
      if (seen.has(entry.id)) continue // a loop of parents never hangs the screen
      seen.add(entry.id)
      lines.push({ entry, depth })
      walk(entry.id, depth + 1)
    }
  }
  walk(undefined, 0)
  // Rows caught in a loop of parents (a under b under a) still show, at the top.
  for (const entry of entries.filter((e) => !seen.has(e.id)).sort(byOrder)) lines.push({ entry, depth: 0 })
  return lines
}

/** The lines left when the bullets under a folded one are put away (at any depth). */
export function collapseLines(lines: Line[]): Line[] {
  const out: Line[] = []
  let under: number | undefined
  for (const line of lines) {
    if (under !== undefined && line.depth > under) continue
    under = line.entry.collapsed ? line.depth : undefined
    out.push(line)
  }
  return out
}

/** How many lines hang under each line that has any (at any depth), by its id. */
export function insideCounts(lines: Line[]): Map<string, number> {
  const counts = new Map<string, number>()
  lines.forEach((line, i) => {
    let j = i + 1
    while (j < lines.length && lines[j].depth > line.depth) j++
    if (j > i + 1) counts.set(line.entry.id, j - i - 1)
  })
  return counts
}

/**
 * The lines left when done bullets are hidden: a done or cancelled task or event goes, and what hangs
 * under it goes with it (a note, a done task). It stays only when a task or an event under it is still
 * not done: then it keeps its place, so that one keeps hanging where it was. The one asked for (by the
 * search) shows as if it weren't done.
 */
export function hideDoneLines(lines: Line[], asked?: string): Line[] {
  const isDone = (entry: Entry) => entry.id !== asked && (entry.status === 'done' || entry.status === 'cancelled') && entry.type !== 'note'
  // Whether a line has, somewhere under it, a task or an event that isn't done, or the one asked for.
  const holds = new Array<boolean>(lines.length).fill(false)
  for (let i = lines.length - 1; i >= 0; i--) {
    for (let j = i + 1; j < lines.length && lines[j].depth > lines[i].depth; j++) {
      const { entry } = lines[j]
      if (entry.id === asked || (entry.type !== 'note' && !isDone(entry)) || holds[j]) {
        holds[i] = true
        break
      }
    }
  }
  // Walking down the page: a line shows when its parent shows and it isn't a done one holding nothing.
  const shown: boolean[] = []
  const parents: { depth: number; shown: boolean }[] = []
  lines.forEach(({ entry, depth }, i) => {
    while (parents.length && parents.at(-1)!.depth >= depth) parents.pop()
    const parentShown = parents.length === 0 || parents.at(-1)!.shown
    shown[i] = parentShown && (!isDone(entry) || holds[i])
    parents.push({ depth, shown: shown[i] })
  })
  return lines.filter((_, i) => shown[i])
}

/** The line at `at` and the ones it hangs under, from it up. */
function upFrom(lines: Line[], at: number): Line[] {
  const up: Line[] = []
  for (let i = at; i >= 0; i--) if (up.length === 0 || lines[i].depth < up.at(-1)!.depth) up.push(lines[i])
  return up
}

/**
 * The lines shown with one more: the one asked for (by the search), put away under a folded bullet, comes back to its
 * place, with the ones it hangs under and the ones that hang under it (unless it is folded itself). The rest stays as
 * it was.
 */
export function withLine(all: Line[], shown: Line[], id: string | undefined): Line[] {
  const at = id ? all.findIndex((line) => line.entry.id === id) : -1
  if (at < 0 || shown.some((line) => line.entry.id === id)) return shown
  let end = at + 1
  while (end < all.length && all[end].depth > all[at].depth) end++
  const lines = new Set([...shown, ...upFrom(all, at), ...collapseLines(all.slice(at, end))])
  return all.filter((line) => lines.has(line))
}

/**
 * The folded bullets that have to open for what is written under `parentId` to show: that one, and the ones it hangs
 * under. Not what is over `asked`, the line that shows with its own lines even folded away (`withLine`).
 */
export function foldsOver(lines: Line[], parentId: string | undefined, asked?: string): string[] {
  const up = upFrom(lines, lines.findIndex((line) => line.entry.id === parentId))
  const top = up.findIndex((line) => line.entry.id === asked)
  return (top < 0 ? up : up.slice(0, top + 1)).flatMap(({ entry }) => (entry.collapsed ? [entry.id] : []))
}

/**
 * Where the line being written goes, sitting at `at` among the lines shown (before `lines[at]`; at the
 * end when it's past the last) and hanging `depth` squares in. It can't hang deeper than one square
 * under the line above it, nor less deep than the line under it (that one would end up on the wrong
 * side of it). Returns the depth it takes, the bullet it goes under and the sibling it goes after
 * (none: it's the first under its parent).
 */
export function writerPlace(lines: Line[], at: number, depth: number): { depth: number; parentId?: string; afterId?: string } {
  const spot = Math.max(0, Math.min(lines.length, at))
  const above = lines[spot - 1]
  const below = lines[spot]
  const most = above ? above.depth + 1 : 0
  const least = Math.min(below?.depth ?? 0, most)
  const d = Math.max(least, Math.min(most, depth))
  let parentId: string | undefined
  let afterId: string | undefined
  for (let i = spot - 1; i >= 0; i--) {
    const line = lines[i]
    if (line.depth === d && afterId === undefined) afterId = line.entry.id
    if (line.depth < d) {
      parentId = line.entry.id
      break
    }
  }
  return { depth: d, ...(parentId && { parentId }), ...(afterId && { afterId }) }
}

/** The depths the line being written can take at `at`: from `least` to `most`. */
export function writerRange(lines: Line[], at: number): { least: number; most: number } {
  const spot = Math.max(0, Math.min(lines.length, at))
  const most = spot > 0 ? lines[spot - 1].depth + 1 : 0
  return { least: Math.min(lines[spot]?.depth ?? 0, most), most }
}

/** The order for a bullet added at the end of these siblings. */
export const nextOrder = (siblings: Pick<Entry, 'order'>[]): number =>
  siblings.reduce((max, e) => Math.max(max, e.order + 1), 0)

/** A change to one bullet's place in the tree. */
export interface Move {
  id: string
  parentId?: string
  order: number
}

const siblingsOf = (entries: Entry[], entry: Entry) =>
  entries.filter((e) => e.id !== entry.id && (e.parentId ?? undefined) === (entry.parentId ?? undefined)).sort(byOrder)

/** "Avançar": the bullet goes under the one right above it, as its last child. Undefined when it can't. */
export function indent(entries: Entry[], id: string): Move | undefined {
  const entry = entries.find((e) => e.id === id)
  if (!entry) return undefined
  const above = siblingsOf(entries, entry).filter((e) => byOrder(e, entry) < 0).at(-1)
  if (!above) return undefined
  return { id, parentId: above.id, order: nextOrder(entries.filter((e) => e.parentId === above.id)) }
}

/** "Recuar": the bullet leaves its parent and comes right after it. Undefined at the top level. */
export function outdent(entries: Entry[], id: string): Move[] | undefined {
  const entry = entries.find((e) => e.id === id)
  const parent = entry?.parentId ? entries.find((e) => e.id === entry.parentId) : undefined
  if (!entry || !parent) return undefined
  // The parent's later siblings move down one place to make room.
  const later = siblingsOf(entries, parent).filter((e) => byOrder(e, parent) > 0)
  return [
    { id, parentId: parent.parentId, order: parent.order + 1 },
    ...later.map((e, i) => ({ id: e.id, parentId: e.parentId, order: parent.order + 2 + i })),
  ]
}

/** The bullets a migration writes: the copy on the new page, and what changes on the old one. */
export interface Migration {
  copy: Omit<Entry, 'id' | 'updatedAt' | 'deleted' | 'dirty'>
  original: { status: EntryStatus; movedTo: Place }
}

/**
 * Carries a task to another page by copying it, as the paper journal does: the copy starts open there,
 * remembers where the task began and where it last came from, and counts one more migration. The old
 * bullet stays where it was, marked > (or < when it went to the future log).
 */
export function migration(entry: Entry, to: JournalPage, order: number): Migration {
  return {
    copy: {
      type: entry.type,
      text: entry.text,
      ...(entry.priority && { priority: true }),
      ...(entry.inspiration && { inspiration: true }),
      ...(entry.marks?.length && { marks: [...entry.marks] }),
      ...(entry.time && { time: entry.time }),
      ...(entry.attach?.length && { attach: entry.attach.map((a) => ({ ...a })) }),
      // The link to the old NoneNote note goes along with the task.
      ...(entry.note && { note: { ...entry.note } }),
      ...placeOf(to),
      status: 'open',
      order,
      originId: entry.originId ?? entry.id,
      migratedFromId: entry.id,
      migrationCount: entry.migrationCount + 1,
    },
    // > to a day or a month; < to a month ahead of the future log, or to a collection.
    original: { status: to.log === 'future' || to.log === 'collection' ? 'scheduled' : 'migrated', movedTo: placeOf(to) },
  }
}

/**
 * What goes along when a bullet migrates: the bullets under it (all the way down) that still matter,
 * in page order. An open task, a note, an open event; not what was done, dropped or already carried.
 */
export function migratingChildren(entries: Entry[], id: string): Entry[] {
  const under = (parentId: string): Entry[] =>
    entries
      .filter((e) => !e.deleted && e.parentId === parentId && e.status === 'open')
      .sort(byOrder)
      .flatMap((child) => [child, ...under(child.id)])
  return under(id)
}

/** An open task carried along this many times or more is shown as dragging. */
export const isStale = (entry: Entry, staleAfter: number): boolean =>
  entry.type === 'task' && entry.status === 'open' && entry.migrationCount >= staleAfter

/** Whether a bullet is still something to do (an open task). */
export const isOpenTask = (entry: Entry): boolean => entry.type === 'task' && entry.status === 'open' && !entry.deleted

/** Why a bullet is in the review: an earlier day, an earlier month, or a future month that arrived. */
export type ReviewKind = 'day' | 'month' | 'future'

export interface ReviewItem {
  entry: Entry
  kind: ReviewKind
}

const KIND_ORDER: Record<ReviewKind, number> = { future: 0, month: 1, day: 2 }

/**
 * What the review goes through, one by one: open tasks of days before today, and open tasks of earlier
 * months' lists (what the older future log kept counts as its month's list: it comes up once the month
 * has passed, like the rest of it). Repeating tasks stay out: the next day brings a new copy. The oldest
 * first.
 */
export function reviewQueue(entries: Entry[], today: DayKey): ReviewItem[] {
  const month = monthOf(today)
  const items: ReviewItem[] = []
  for (const entry of entries) {
    if (entry.deleted || entry.status !== 'open') continue
    // A repeating task comes back on its own: a day it was missed is not carried along.
    if (entry.repeat || entry.seriesId) continue
    if (entry.log === 'daily' && entry.type === 'task' && entry.date && entry.date < today) items.push({ entry, kind: 'day' })
    else if ((entry.log === 'monthly' || entry.log === 'future') && entry.type === 'task' && entry.month && entry.month < month)
      items.push({ entry, kind: 'month' })
  }
  const when = (e: Entry) => e.date ?? e.month ?? ''
  return items.sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || when(a.entry).localeCompare(when(b.entry)) || byOrder(a.entry, b.entry),
  )
}

/** The months the future log shows: from the one after `month`, `count` of them. */
export const futureMonths = (month: MonthKey, count = 12): MonthKey[] =>
  Array.from({ length: count }, (_, i) => shiftMonth(month, i + 1))

/** The months the Futuro page shows: the current one (its list and the days still ahead) and the next 12. */
export const futureLogMonths = (month: MonthKey): MonthKey[] => [month, ...futureMonths(month)]

/**
 * Whether a bullet written on a day shows under its month on the Futuro page: only days after today
 * (today and the days gone by have their own pages), and not a bullet left out of the calendar.
 */
export const showsInFuture = (entry: Entry, today: DayKey): boolean => !!entry.date && entry.date > today && !entry.offCalendar

/** The log a page belongs to, in Portuguese, for a line like "veio do mês". */
export const LOG_LABEL: Record<EntryLog, string> = { daily: 'dia', monthly: 'mês', future: 'futuro', collection: 'coleção' }

/** A bullet written back as a line of rapid logging, for editing it ("* o 14:30 Dentista"). */
export function quickText(entry: Pick<Entry, 'type' | 'text' | 'priority' | 'inspiration' | 'marks' | 'time'>): string {
  const signs = [entry.priority && '*', entry.inspiration && '!', ...(entry.marks ?? []), entry.type === 'event' && 'o', entry.type === 'note' && '-']
  return [...signs.filter(Boolean), entry.time, entry.text].filter(Boolean).join(' ')
}
