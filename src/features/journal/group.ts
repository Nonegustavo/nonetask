import { db, type NoneTaskDB } from '../../db/schema'
import { remove } from '../../db/repo'
import type { Entry, EntryType } from '../../db/types'
import type { JournalPage, QuickEntry } from './logic'
import { entryMarks, markChange } from './marks'
import { editEntry, editSeries, migrate, removeFromSeries, setStatus } from './store'

/** What is done to several bullets marked at once. Each one is changed as it would be alone; what hangs under one isn't touched unless it is marked too. */

const inSeries = (entry: Entry) => !!entry.seriesId || !!entry.repeat

/** Whether a bullet can still be concluded: an open task or event. */
export const canConclude = (entry: Entry): boolean => entry.type !== 'note' && entry.status === 'open'

/** Concludes the ones still open; returns the rows as they were, for the undo (as all of these do). */
export async function concludeAll(entries: Entry[], database: NoneTaskDB = db): Promise<Entry[]> {
  const open = entries.filter(canConclude)
  for (const entry of open) await setStatus(entry.id, 'done', database)
  return open
}

/** Deletes them (to the trash); of one that repeats, only this day's goes. */
export async function removeAll(entries: Entry[], database: NoneTaskDB = db): Promise<Entry[]> {
  const before: Entry[] = []
  for (const entry of entries) {
    if (inSeries(entry)) before.push(...(await removeFromSeries(entry.id, 'one', database)))
    else {
      await remove(database.entries, entry.id)
      before.push(entry)
    }
  }
  return before
}

/** What the editing of several changes on all of them: their kind, and signifiers put on (true) or taken off (false). */
export interface GroupChange {
  type?: EntryType
  marks: Record<string, boolean>
}

/** A bullet's line as the change leaves it; undefined when it already is so. */
export function changedLine(entry: Entry, { type = entry.type, marks }: GroupChange): QuickEntry | undefined {
  let next: Pick<Entry, 'priority' | 'inspiration' | 'marks'> = { priority: entry.priority, inspiration: entry.inspiration, marks: entry.marks }
  const has = new Set(entryMarks(entry))
  const flips = Object.entries(marks).filter(([symbol, on]) => has.has(symbol) !== on)
  if (type === entry.type && flips.length === 0) return undefined
  for (const [symbol, on] of flips) next = { ...next, ...markChange(next, symbol, on) }
  // A note keeps no time.
  return { type, text: entry.text, ...next, ...(type !== 'note' && entry.time && { time: entry.time }) }
}

/** Changes the kind and the signifiers of all of them; of one that repeats, only this day's. */
export async function editAll(entries: Entry[], change: GroupChange, database: NoneTaskDB = db): Promise<Entry[]> {
  const before: Entry[] = []
  for (const entry of entries) {
    const quick = changedLine(entry, change)
    if (!quick) continue
    if (inSeries(entry)) before.push(...(await editSeries(entry.id, quick, 'one', database)))
    else {
      await editEntry(entry.id, quick, database)
      before.push(entry)
    }
  }
  return before
}

/**
 * The marked bullets that migrate: the open ones, without those that go along with another marked one (what is open
 * under a bullet, all the way down, goes with it: they would go twice). `page` is everything on their page.
 */
export function migrating(entries: Entry[], page: Entry[]): Entry[] {
  const open = entries.filter((entry) => entry.status === 'open')
  const chosen = new Set(open.map((entry) => entry.id))
  const byId = new Map(page.map((entry) => [entry.id, entry]))
  return open.filter((entry) => {
    const seen = new Set([entry.id])
    let parent = entry.parentId ? byId.get(entry.parentId) : undefined
    while (parent && parent.status === 'open' && !seen.has(parent.id)) {
      if (chosen.has(parent.id)) return false
      seen.add(parent.id)
      parent = parent.parentId ? byId.get(parent.parentId) : undefined
    }
    return true
  })
}

/** Carries them to another page, in their order; returns how many went. */
export async function migrateAll(entries: Entry[], page: Entry[], to: JournalPage, database: NoneTaskDB = db): Promise<number> {
  const going = migrating(entries, page)
  for (const entry of going) await migrate(entry.id, to, database)
  return going.length
}
