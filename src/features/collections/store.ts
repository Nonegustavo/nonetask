import { notifyLocalChange } from '../../db/events'
import { db, type NoneTaskDB } from '../../db/schema'
import type { Collection, Entry } from '../../db/types'
import { newId } from '../../lib/ids'

/** The collections in the order of the index (deleted ones left out). */
export const indexOrder = (rows: Collection[]): Collection[] =>
  rows.filter((row) => !row.deleted).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'pt-BR'))

/** Starts a collection at the end of the index. */
export async function createCollection(title: string, database: NoneTaskDB = db): Promise<Collection> {
  const rows = indexOrder(await database.collections.toArray())
  const row: Collection = {
    id: newId(),
    title: title.trim(),
    order: rows.length ? rows[rows.length - 1].order + 1 : 0,
    updatedAt: Date.now(),
    deleted: 0,
    dirty: 1,
  }
  await database.collections.put(row)
  notifyLocalChange()
  return row
}

export async function renameCollection(id: string, title: string, database: NoneTaskDB = db): Promise<void> {
  await database.collections.update(id, { title: title.trim(), updatedAt: Date.now(), dirty: 1 })
  notifyLocalChange()
}

/** What a delete took away, to put it back. */
export interface Removed {
  collection: Collection
  entries: Entry[]
}

/** Deletes a collection with its bullets (both kept as deleted, so they can come back). */
export async function deleteCollection(id: string, database: NoneTaskDB = db): Promise<Removed | undefined> {
  return database.transaction('rw', database.collections, database.entries, async () => {
    const collection = await database.collections.get(id)
    if (!collection || collection.deleted) return undefined
    const entries = (await database.entries.where('collection').equals(id).toArray()).filter((e) => !e.deleted)
    const now = Date.now()
    await database.collections.put({ ...collection, deleted: 1, updatedAt: now, dirty: 1 })
    await database.entries.bulkPut(entries.map((e) => ({ ...e, deleted: 1 as const, updatedAt: now, dirty: 1 as const })))
    notifyLocalChange()
    return { collection, entries }
  })
}

/** The undo of a delete: the collection and its bullets as they were. */
export async function restoreCollection(removed: Removed, database: NoneTaskDB = db): Promise<void> {
  const now = Date.now()
  await database.transaction('rw', database.collections, database.entries, async () => {
    await database.collections.put({ ...removed.collection, deleted: 0, updatedAt: now, dirty: 1 })
    await database.entries.bulkPut(removed.entries.map((e) => ({ ...e, deleted: 0 as const, updatedAt: now, dirty: 1 as const })))
  })
  notifyLocalChange()
}

/** How many open tasks each collection has, by its id. */
export function openCounts(entries: Entry[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    if (entry.deleted || entry.log !== 'collection' || !entry.collection) continue
    if (entry.type !== 'task' || entry.status !== 'open') continue
    counts.set(entry.collection, (counts.get(entry.collection) ?? 0) + 1)
  }
  return counts
}
