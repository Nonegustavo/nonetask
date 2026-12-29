import { notifyLocalChange } from '../../db/events'
import { pageRows } from '../../db/pages'
import { mutate, save } from '../../db/repo'
import { db, type NoneTaskDB } from '../../db/schema'
import type { DayKey, Entry, EntryStatus, Reflection, Repeat } from '../../db/types'
import { newId } from '../../lib/ids'
import { markChange } from './marks'
import { byOrder, indent, isOn, migratingChildren, migration, nextOrder, outdent, placeOf, type JournalPage, type Move, type QuickEntry } from './logic'
import { daysAhead, fallsOn, instanceId, lookOf, repeatCopy, repeats, writtenIds } from './repeat'
import { holidaySettings, setHolidaySettings } from '../../lib/holidays'
import { SETTINGS_ID } from '../../db/schema'
import { shiftDay } from '../../lib/dates'

const alivePage = async (page: JournalPage, database: NoneTaskDB) => (await pageRows(page, database)).filter((e) => isOn(e, page))

/** Writes a line of rapid logging at the end of a page (or under `parentId`). */
export async function addEntry(page: JournalPage, quick: QuickEntry, parentId?: string, database: NoneTaskDB = db): Promise<Entry> {
  const siblings = (await alivePage(page, database)).filter((e) => (e.parentId ?? undefined) === parentId)
  return save(database.entries, {
    ...quick,
    ...placeOf(page),
    ...(parentId && { parentId }),
    status: 'open',
    order: nextOrder(siblings),
    migrationCount: 0,
  })
}

/**
 * Writes a line of rapid logging under `parentId` (or at the top), right after the sibling `afterId`
 * (first under its parent without one): the line being written can sit anywhere on the page. The
 * siblings after it move down one place. One transaction, so they never share a place.
 */
export async function addEntryAt(
  page: JournalPage,
  quick: QuickEntry,
  parentId: string | undefined,
  afterId: string | undefined,
  database: NoneTaskDB = db,
): Promise<Entry> {
  const row = await database.transaction('rw', database.entries, async () => {
    const siblings = (await alivePage(page, database)).filter((e) => (e.parentId ?? undefined) === parentId).sort(byOrder)
    const after = afterId ? siblings.findIndex((e) => e.id === afterId) : -1
    const now = Date.now()
    const entry: Entry = {
      ...quick,
      ...placeOf(page),
      ...(parentId && { parentId }),
      status: 'open',
      order: 0,
      migrationCount: 0,
      id: newId(),
      updatedAt: now,
      deleted: 0,
      dirty: 1,
    }
    const ordered = [...siblings.slice(0, after + 1), entry, ...siblings.slice(after + 1)]
    for (const [order, sibling] of ordered.entries()) {
      if (sibling === entry) await database.entries.put({ ...entry, order })
      else if (sibling.order !== order) await database.entries.put({ ...sibling, order, updatedAt: now, dirty: 1 })
    }
    return { ...entry, order: ordered.indexOf(entry) }
  })
  notifyLocalChange()
  return row
}

/** Done ↔ open, for a task. */
export const toggleDone = (id: string, database: NoneTaskDB = db) =>
  mutate(database.entries, id, (entry): Entry =>
    entry.status === 'done' ? { ...entry, status: 'open', closedAt: undefined } : { ...entry, status: 'done', closedAt: Date.now() },
  )

/** Sets what became of a bullet (cancelled, open again…). */
export const setStatus = (id: string, status: EntryStatus, database: NoneTaskDB = db) =>
  mutate(database.entries, id, (entry) => ({
    ...entry,
    status,
    closedAt: status === 'done' || status === 'cancelled' ? Date.now() : undefined,
  }))

/** Folds the bullets under a bullet away, or opens them again. */
export const setCollapsed = (id: string, collapsed: boolean, database: NoneTaskDB = db) =>
  mutate(database.entries, id, (entry) => ({ ...entry, collapsed: collapsed ? (true as const) : undefined }))

/** Changes what a bullet says (its kind, signs and time come from the same rapid-logging line). */
export const editEntry = (id: string, quick: QuickEntry, database: NoneTaskDB = db) =>
  mutate(database.entries, id, (entry) => ({
    ...entry,
    type: quick.type,
    text: quick.text,
    priority: quick.priority,
    inspiration: quick.inspiration,
    marks: quick.marks,
    time: quick.time,
  }))

/** What can be set on a bullet that holds for its whole series: out of the calendar, and its reminder's lead. */
export interface EntryOptions {
  offCalendar?: boolean
  /** Minutes before; null goes back to Ajustes > Lembretes. */
  remindBefore?: number | null
}

/**
 * Leaves a bullet out of the future log and the calendar's dots (or puts it back), or sets how long
 * before its time its reminder rings. On a bullet that repeats, the whole series takes it: its first
 * bullet, the copies already written and the ones to come.
 */
export async function setEntryOptions(id: string, options: EntryOptions, database: NoneTaskDB = db): Promise<void> {
  await database.transaction('rw', database.entries, async () => {
    const entry = await database.entries.get(id)
    if (!entry) return
    const sourceId = entry.seriesId ?? (entry.repeat ? entry.id : undefined)
    const rows = sourceId
      ? [...(await database.entries.where('id').equals(sourceId).toArray()), ...(await database.entries.where('id').startsWith(`${sourceId}~`).toArray())]
      : [entry]
    const now = Date.now()
    await database.entries.bulkPut(
      rows.map((row) => {
        const next: Entry = { ...row, updatedAt: now, dirty: 1 }
        if (options.offCalendar !== undefined) {
          if (options.offCalendar) next.offCalendar = true
          else delete next.offCalendar
        }
        if (options.remindBefore !== undefined) {
          if (options.remindBefore === null) delete next.remindBefore
          else next.remindBefore = options.remindBefore
        }
        return next
      }),
    )
  })
  notifyLocalChange()
}

/** Puts a signifier on a bullet, or takes it off. */
export const setMark = (id: string, symbol: string, on: boolean, database: NoneTaskDB = db) =>
  mutate(database.entries, id, (entry) => ({ ...entry, ...markChange(entry, symbol, on) }))

/**
 * Carries a task to another page: a copy there, and the old bullet marked > (or <). The bullets under it
 * that still matter go along, under the copy (their old tasks marked too; a note stays where it was as
 * well, as written). One transaction, so the copy never exists without the mark, nor the other way round.
 */
export async function migrate(id: string, to: JournalPage, database: NoneTaskDB = db): Promise<Entry | undefined> {
  const copy = await database.transaction('rw', database.entries, async () => {
    const entry = await database.entries.get(id)
    if (!entry || entry.deleted) return undefined
    const target = (await alivePage(to, database)).filter((e) => !e.parentId)
    const { copy, original } = migration(entry, to, nextOrder(target))
    const now = Date.now()
    const row: Entry = { ...copy, id: newId(), updatedAt: now, deleted: 0, dirty: 1 }
    await database.entries.put(row)
    await database.entries.put({ ...entry, ...original, updatedAt: now, dirty: 1 })
    // The children: each copied under the copy of its parent, keeping its place among its siblings.
    const page = await database.entries.filter((e) => e.log === entry.log && e.date === entry.date && e.month === entry.month && e.collection === entry.collection).toArray()
    const newIds = new Map([[entry.id, row.id]])
    for (const child of migratingChildren(page, entry.id)) {
      const moved = migration(child, to, child.order)
      const childRow: Entry = { ...moved.copy, parentId: newIds.get(child.parentId!), id: newId(), updatedAt: now, deleted: 0, dirty: 1 }
      newIds.set(child.id, childRow.id)
      await database.entries.put(childRow)
      if (child.type === 'task') await database.entries.put({ ...child, ...moved.original, updatedAt: now, dirty: 1 })
    }
    return row
  })
  if (copy) notifyLocalChange()
  return copy
}

async function applyMoves(moves: Move[], database: NoneTaskDB) {
  const now = Date.now()
  await database.transaction('rw', database.entries, async () => {
    for (const move of moves) {
      const entry = await database.entries.get(move.id)
      if (entry) await database.entries.put({ ...entry, parentId: move.parentId, order: move.order, updatedAt: now, dirty: 1 })
    }
  })
  notifyLocalChange()
}

/** Puts a bullet under the one above it. False when there is none. */
export async function indentEntry(page: JournalPage, id: string, database: NoneTaskDB = db): Promise<boolean> {
  const move = indent(await alivePage(page, database), id)
  if (move) await applyMoves([move], database)
  return move !== undefined
}

/** Takes a bullet out from under its parent. False when it's at the top already. */
export async function outdentEntry(page: JournalPage, id: string, database: NoneTaskDB = db): Promise<boolean> {
  const moves = outdent(await alivePage(page, database), id)
  if (moves) await applyMoves(moves, database)
  return moves !== undefined
}

/** The review's text for a day or a month. */
export const reflectionId = (page: { date: string } | { month: string }): string =>
  'date' in page ? `day:${page.date}` : `month:${page.month}`

export async function saveReflection(
  page: { date: string } | { month: string },
  text: string,
  question?: string,
  database: NoneTaskDB = db,
): Promise<Reflection> {
  return save(database.reflections, { id: reflectionId(page), ...page, text, ...(question && { question }) })
}

/**
 * The bullets that start a series still running (one deleted alone still counts: its series goes on). All the rows are
 * read at once and sorted out here: one by one in the database it takes five times longer, and the search waits for it.
 */
export const repeatingSources = async (database: NoneTaskDB = db): Promise<Entry[]> => (await database.entries.toArray()).filter(repeats)

/** Makes the holidays in the settings the ones the repetitions go by (they may not have loaded yet). */
export async function loadHolidays(database: NoneTaskDB = db): Promise<void> {
  const settings = await database.settings.get(SETTINGS_ID)
  setHolidaySettings(holidaySettings(settings?.holidays))
}

/** The bullets of the days after `after` (today, or a later day), up to `last`, the repeating ones not written yet included. Writes nothing. */
export async function readDaysAhead(after: DayKey, last: DayKey, database: NoneTaskDB = db): Promise<Entry[]> {
  await loadHolidays(database)
  const [rows, sources] = await Promise.all([
    // Deleted rows too: a deleted repeating copy must not come back.
    database.entries.where('date').between(after, last, false, true).toArray(),
    repeatingSources(database),
  ])
  return daysAhead(rows, sources, after, last)
}

/**
 * Writes the copies of the repeating bullets that fall on `day` and aren't there yet, at the end of the
 * day's page. A copy that was deleted stays deleted, unless a change of the rule took it. Returns how many were written.
 */
export async function ensureRepeats(day: DayKey, database: NoneTaskDB = db): Promise<number> {
  await loadHolidays(database)
  const written = await database.transaction('rw', database.entries, async () => {
    const sources = (await repeatingSources(database)).filter((source) => fallsOn(source, day))
    if (sources.length === 0) return 0
    const existing = await database.entries.bulkGet(sources.map((source) => instanceId(source.id, day)))
    const written = writtenIds(existing.filter((row) => row !== undefined))
    const missing = sources.filter((source) => !written.has(instanceId(source.id, day)))
    if (missing.length === 0) return 0
    let order = nextOrder((await alivePage({ log: 'daily', date: day }, database)).filter((e) => !e.parentId))
    // A fresh copy carries the oldest possible time: when another device already wrote (and maybe
    // ticked) the same copy, its version wins on both sides of the sync instead of this blank one. One
    // that comes back after a change of the rule has to win over its own deletion instead.
    const time = (source: Entry) => {
      const dropped = existing.find((row) => row?.id === instanceId(source.id, day))
      return dropped ? Math.max(Date.now(), dropped.updatedAt + 1) : 1
    }
    await database.entries.bulkPut(missing.map((source) => ({ ...repeatCopy(source, day, order++), updatedAt: time(source), deleted: 0 as const, dirty: 1 as const })))
    return missing.length
  })
  if (written > 0) notifyLocalChange()
  return written
}

/**
 * Makes a bullet repeat, changes how, or stops it (`repeat` undefined). On a copy, it is the series'
 * first bullet that changes. The copies already written for the days after `today` that are still open
 * and that the new rule doesn't name go away, marked `dropped`: their days come back if the rule names them again.
 */
export async function setRepeat(id: string, repeat: Omit<Repeat, 'from'> | undefined, today: DayKey, database: NoneTaskDB = db): Promise<void> {
  await loadHolidays(database)
  await database.transaction('rw', database.entries, async () => {
    const entry = await database.entries.get(id)
    if (!entry) return
    const sourceId = entry.seriesId ?? entry.id
    const source = entry.seriesId ? await database.entries.get(entry.seriesId) : entry
    const now = Date.now()
    let next = source
    if (source) {
      const from = source.repeat?.from ?? (source.date && source.date > today ? source.date : today)
      // The series' end and a first bullet deleted alone stay as they were when only the rule changes.
      const kept = {
        ...(source.repeat?.until && { until: source.repeat.until }),
        ...(source.repeat?.keepsGoing && { keepsGoing: true as const }),
        ...(source.repeat?.look && { look: source.repeat.look }),
      }
      next = { ...source, repeat: repeat && { ...clean(repeat), from, ...kept }, updatedAt: now, dirty: 1 }
      await database.entries.put(next)
    }
    const later = await database.entries.where('date').above(today).filter((e) => e.seriesId === sourceId && e.status === 'open' && !e.deleted && !(next && fallsOn(next, e.date!))).toArray()
    await database.entries.bulkPut(later.map((e) => ({ ...e, deleted: 1 as const, dropped: true as const, updatedAt: now, dirty: 1 as const })))
  })
  notifyLocalChange()
}

/** Leaves out the fields that are undefined (Dexie and the sync would keep them as keys). */
const clean = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

/** Which bullets of a series a deletion takes: this one, this one and the ones after it, or all of them. */
export type SeriesScope = 'one' | 'following' | 'all'

/**
 * Deletes a bullet of a repeating series. `one`: only this day (the series goes on, even when this is
 * its first bullet). `following`: this day and the ones after it, written or not (the series ends the
 * day before). `all`: the whole series, before and after. Returns the rows as they were, for the undo.
 */
export async function removeFromSeries(id: string, scope: SeriesScope, database: NoneTaskDB = db): Promise<Entry[]> {
  const before = await database.transaction('rw', database.entries, async () => {
    const entry = await database.entries.get(id)
    if (!entry || entry.deleted) return []
    const sourceId = entry.seriesId ?? entry.id
    const source = entry.seriesId ? await database.entries.get(entry.seriesId) : entry
    const day = entry.date
    const copies = await database.entries.filter((e) => e.seriesId === sourceId && !e.deleted).toArray()
    const now = Date.now()
    const changed: Entry[] = []
    const put = async (row: Entry, change: Partial<Entry>) => {
      changed.push(row)
      await database.entries.put({ ...row, ...change, updatedAt: now, dirty: 1 })
    }
    if (scope === 'one') {
      const isSource = !entry.seriesId && !!entry.repeat
      await put(entry, isSource ? { deleted: 1, repeat: { ...entry.repeat!, keepsGoing: true } } : { deleted: 1 })
      return changed
    }
    const takes = (row: Entry) => scope === 'all' || (!!day && !!row.date && row.date >= day)
    for (const copy of copies) if (copy.id !== entry.id && takes(copy)) await put(copy, { deleted: 1 })
    if (entry.seriesId) await put(entry, { deleted: 1 })
    if (source && source.repeat) {
      const whole = scope === 'all' || !day || (source.date !== undefined && source.date >= day)
      // The whole series: its first bullet goes and the series with it. From a day on: it ends the day before.
      const { keepsGoing: _alone, ...rule } = source.repeat
      if (whole) await put(source, { deleted: 1, repeat: rule })
      else await put(source, { repeat: { ...source.repeat, until: shiftDay(day, -1) } })
    }
    return changed
  })
  if (before.length > 0) notifyLocalChange()
  return before
}

/** A bullet with what a rapid-logging line says: its kind, text, signs and time. */
const withQuick = (entry: Entry, quick: QuickEntry): Entry => ({
  ...entry,
  type: quick.type,
  text: quick.text,
  priority: quick.priority,
  inspiration: quick.inspiration,
  marks: quick.marks,
  time: quick.time,
})

/**
 * Changes what a bullet of a repeating series says. `one`: only this day (when it's the series' first
 * bullet, the next copies keep saying what they said). `following`: this day and the ones after it,
 * written or not; the days before keep their words. `all`: every day, before and after. Returns the rows
 * as they were, for an undo.
 */
export async function editSeries(id: string, quick: QuickEntry, scope: SeriesScope, database: NoneTaskDB = db): Promise<Entry[]> {
  const before = await database.transaction('rw', database.entries, async () => {
    const entry = await database.entries.get(id)
    if (!entry || entry.deleted) return []
    const source = entry.seriesId ? await database.entries.get(entry.seriesId) : entry.repeat ? entry : undefined
    const now = Date.now()
    const changed: Entry[] = []
    const put = async (row: Entry, next: Entry) => {
      changed.push(row)
      await database.entries.put({ ...next, updatedAt: now, dirty: 1 })
    }
    const isSource = !!source && source.id === entry.id
    if (!source || !source.repeat) {
      await put(entry, withQuick(entry, quick))
      return changed
    }
    if (scope === 'one') {
      // The first bullet alone: the copies to come keep what it said until now.
      if (isSource) await put(entry, withQuick({ ...entry, repeat: { ...source.repeat, look: source.repeat.look ?? lookOf(entry) } }, quick))
      else await put(entry, withQuick(entry, quick))
      return changed
    }
    const day = entry.date
    const whole = scope === 'all' || isSource || !day || (source.date !== undefined && source.date >= day)
    const copies = await database.entries.filter((e) => e.seriesId === source.id && !e.deleted).toArray()
    for (const copy of copies) if (whole || (!!copy.date && copy.date >= day!)) await put(copy, withQuick(copy, quick))
    if (whole) {
      // The first bullet says it again for all of them.
      const { look: _look, ...rule } = source.repeat
      await put(source, withQuick({ ...source, repeat: rule }, quick))
    } else {
      // The days before keep their words, the first bullet among them; the series says the new ones.
      await put(source, { ...source, repeat: { ...source.repeat, look: lookOf(withQuick(source, quick)) } })
    }
    return changed
  })
  if (before.length > 0) notifyLocalChange()
  return before
}

/** Puts rows back as they were before a change (the undo of `removeFromSeries` and `editSeries`). */
export async function putBack(rows: Entry[], database: NoneTaskDB = db): Promise<void> {
  if (rows.length === 0) return
  const now = Date.now()
  await database.entries.bulkPut(rows.map((row) => ({ ...row, updatedAt: now, dirty: 1 as const })))
  notifyLocalChange()
}

/**
 * Moves a bullet to place `index` among its siblings (the bullets under the same parent, on the same
 * page); its own bullets go with it. False when nothing changed.
 */
export async function reorderEntry(page: JournalPage, id: string, index: number, database: NoneTaskDB = db): Promise<boolean> {
  const entries = await alivePage(page, database)
  const entry = entries.find((e) => e.id === id)
  if (!entry) return false
  const siblings = entries.filter((e) => (e.parentId ?? undefined) === (entry.parentId ?? undefined)).sort(byOrder)
  const from = siblings.findIndex((e) => e.id === id)
  const others = siblings.filter((e) => e.id !== id)
  const to = Math.max(0, Math.min(others.length, index))
  if (to === from) return false
  others.splice(to, 0, entry)
  const moves = others.flatMap((e, order) => (e.order === order && e.id !== id ? [] : [{ id: e.id, parentId: e.parentId, order }]))
  await applyMoves(moves, database)
  return true
}

/** Moves a bullet one place up (-1) or down (1) among its siblings. False at the end. */
export async function nudgeEntry(page: JournalPage, id: string, by: -1 | 1, database: NoneTaskDB = db): Promise<boolean> {
  const entries = await alivePage(page, database)
  const entry = entries.find((e) => e.id === id)
  if (!entry) return false
  const siblings = entries.filter((e) => (e.parentId ?? undefined) === (entry.parentId ?? undefined)).sort(byOrder)
  return reorderEntry(page, id, siblings.findIndex((e) => e.id === id) + by, database)
}
