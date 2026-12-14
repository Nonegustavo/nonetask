import { notifyLocalChange } from '../../db/events'
import { mutate, save } from '../../db/repo'
import { db, type NoneTaskDB } from '../../db/schema'
import type { Entry, EntryStatus, Reflection } from '../../db/types'
import { newId } from '../../lib/ids'
import { markChange } from './marks'
import { indent, isOn, migration, nextOrder, outdent, placeOf, type JournalPage, type Move, type QuickEntry } from './logic'

const alivePage = async (page: JournalPage, database: NoneTaskDB) =>
  (page.log === 'daily'
    ? await database.entries.where('date').equals(page.date).toArray()
    : await database.entries.where('month').equals(page.month).toArray()
  ).filter((e) => isOn(e, page))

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

/** Puts a signifier on a bullet, or takes it off. */
export const setMark = (id: string, symbol: string, on: boolean, database: NoneTaskDB = db) =>
  mutate(database.entries, id, (entry) => ({ ...entry, ...markChange(entry, symbol, on) }))

/**
 * Carries a task to another page: a copy there, and the old bullet marked > (or <). One transaction,
 * so the copy never exists without the mark, nor the other way round.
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

export async function saveReflection(page: { date: string } | { month: string }, text: string, database: NoneTaskDB = db): Promise<Reflection> {
  return save(database.reflections, { id: reflectionId(page), ...page, text })
}
