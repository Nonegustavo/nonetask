import type { DayKey, Entry, EntryLog, EntryStatus, EntryType, MonthKey } from '../../db/types'
import { monthOf, shiftMonth } from '../../lib/months'
import { firstGrapheme } from './marks'

/** A page of the journal: one day, one month's task list, or one month of the future log. */
export type JournalPage =
  | { log: 'daily'; date: DayKey }
  | { log: 'monthly'; month: MonthKey }
  | { log: 'future'; month: MonthKey }

/** What one line of rapid logging says. */
export interface QuickEntry {
  type: EntryType
  text: string
  priority?: boolean
  inspiration?: boolean
  /** Other signifiers, by symbol. */
  marks?: string[]
  time?: string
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
export function parseQuick(input: string, defaultType: EntryType = 'task', extraMarks: readonly string[] = []): QuickEntry | undefined {
  let rest = input.trim()
  const entry: QuickEntry = { type: defaultType, text: '' }
  let typed = false
  for (;;) {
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
  const time = TIME.exec(rest)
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
  return (entry.log === 'monthly' || entry.log === 'future') && entry.month === page.month
}

/** Where a new bullet on a page is stored: a month ahead is that month's own list. */
export function placeOf(page: JournalPage): Pick<Entry, 'log' | 'date' | 'month'> {
  return page.log === 'daily' ? { log: 'daily', date: page.date } : { log: 'monthly', month: page.month }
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

/**
 * The lines left when done bullets are hidden: a done task or event goes, unless something under it is
 * still showing (it stays, so what hangs under it keeps its place).
 */
export function hideDoneLines(lines: Line[]): Line[] {
  const shown = new Array<boolean>(lines.length)
  for (let i = lines.length - 1; i >= 0; i--) {
    const { entry, depth } = lines[i]
    if (!(entry.status === 'done' && entry.type !== 'note')) {
      shown[i] = true
      continue
    }
    let below = false
    for (let j = i + 1; j < lines.length && lines[j].depth > depth; j++) below ||= shown[j]
    shown[i] = below
  }
  return lines.filter((_, i) => shown[i])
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
  original: { status: EntryStatus }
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
      // The link to the NoneNote note goes along with the task.
      ...(entry.note && { note: { ...entry.note } }),
      ...placeOf(to),
      status: 'open',
      order,
      originId: entry.originId ?? entry.id,
      migratedFromId: entry.id,
      migrationCount: entry.migrationCount + 1,
    },
    original: { status: to.log === 'future' ? 'scheduled' : 'migrated' },
  }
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

/** The log a page belongs to, in Portuguese, for a line like "veio do mês". */
export const LOG_LABEL: Record<EntryLog, string> = { daily: 'dia', monthly: 'mês', future: 'futuro' }

/** A bullet written back as a line of rapid logging, for editing it ("* o 14:30 Dentista"). */
export function quickText(entry: Pick<Entry, 'type' | 'text' | 'priority' | 'inspiration' | 'marks' | 'time'>): string {
  const signs = [entry.priority && '*', entry.inspiration && '!', ...(entry.marks ?? []), entry.type === 'event' && 'o', entry.type === 'note' && '-']
  return [...signs.filter(Boolean), entry.time, entry.text].filter(Boolean).join(' ')
}
