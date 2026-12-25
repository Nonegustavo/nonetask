import { notifyLocalChange } from '../../db/events'
import { db, type NoneTaskDB } from '../../db/schema'
import { saveOrder } from '../../db/repo'
import type { Collection, DayKey, Drawing, Entry } from '../../db/types'
import { newId } from '../../lib/ids'
import type { CollectionModel, Seed } from './templates'
import { toggleTick } from './tracker'

/** The collections in the order of the index (deleted ones left out; archived ones too, unless asked). */
export const indexOrder = (rows: Collection[], archived = true): Collection[] =>
  rows.filter((row) => !row.deleted && (archived || !row.archived)).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'pt-BR'))

/** Puts a collection away (out of the index, into "Arquivadas"), or back. */
export async function archiveCollection(id: string, archived: boolean, database: NoneTaskDB = db): Promise<void> {
  await database.collections.update(id, { archived: archived || undefined, updatedAt: Date.now(), dirty: 1 })
  notifyLocalChange()
}

/** Moves a collection to `index` among the others of the index (by the order shown). */
export async function moveCollection(id: string, index: number, database: NoneTaskDB = db): Promise<void> {
  const rows = indexOrder(await database.collections.toArray())
  const from = rows.findIndex((row) => row.id === id)
  if (from < 0) return
  const [row] = rows.splice(from, 1)
  rows.splice(Math.max(0, Math.min(index, rows.length)), 0, row)
  await saveOrder(database.collections, rows)
}

/**
 * Where a collection dropped before the `index`th of the other ones listed (`listed`: the ones not put away) goes
 * among all the other ones, the `index` that moveCollection takes: the archived ones keep their places.
 */
export function placeAmongAll(all: Collection[], listed: Collection[], id: string, index: number): number {
  const rest = all.filter((row) => row.id !== id)
  const others = listed.filter((row) => row.id !== id)
  const before = others.at(index)
  if (before) return rest.findIndex((row) => row.id === before.id)
  const last = others.at(-1)
  return last ? rest.findIndex((row) => row.id === last.id) + 1 : 0
}

/** Draws the cover of a collection (undefined takes it off). */
export async function setCover(id: string, cover: Drawing | undefined, database: NoneTaskDB = db): Promise<void> {
  await database.collections.update(id, { cover, updatedAt: Date.now(), dirty: 1 })
  notifyLocalChange()
}

/**
 * Starts a collection at the end of the index, empty or from a model (its hint, habits, cover and
 * bullets, all open).
 */
export async function createCollection(title: string, model?: CollectionModel, database: NoneTaskDB = db): Promise<Collection> {
  const now = Date.now()
  const row: Collection = {
    id: newId(),
    title: title.trim(),
    order: 0,
    ...(model?.hint && { hint: model.hint }),
    ...(model?.kind && { kind: model.kind }),
    ...(model?.habits?.length && { habits: model.habits.map((name) => ({ id: newId(), name })) }),
    ...(model?.cover && { cover: model.cover }),
    updatedAt: now,
    deleted: 0,
    dirty: 1,
  }
  const entries: Entry[] = []
  const plant = (seeds: Seed[], parentId?: string) =>
    seeds.forEach(({ children, ...seed }, order) => {
      const id = newId()
      entries.push({
        ...seed,
        id,
        log: 'collection',
        collection: row.id,
        ...(parentId && { parentId }),
        status: 'open',
        order,
        migrationCount: 0,
        updatedAt: now,
        deleted: 0,
        dirty: 1,
      })
      if (children?.length) plant(children, id)
    })
  plant(model?.entries ?? [])
  await database.transaction('rw', database.collections, database.entries, async () => {
    const rows = indexOrder(await database.collections.toArray())
    row.order = rows.length ? rows[rows.length - 1].order + 1 : 0
    await database.collections.put(row)
    if (entries.length) await database.entries.bulkPut(entries)
  })
  notifyLocalChange()
  return row
}

/** Changes a collection's other fields: a tracker's habits and marks, its hint, whether it is a model. */
export async function updateCollection(
  id: string,
  fields: Partial<Pick<Collection, 'habits' | 'ticks' | 'hint' | 'template' | 'kind' | 'hideDone'>>,
  database: NoneTaskDB = db,
): Promise<void> {
  await database.collections.update(id, { ...fields, updatedAt: Date.now(), dirty: 1 })
  notifyLocalChange()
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
    // To the trash: the collection shows there, and its bullets come back with it.
    await database.collections.put({ ...collection, deleted: 1, trashedAt: now, updatedAt: now, dirty: 1 })
    await database.entries.bulkPut(entries.map((e) => ({ ...e, deleted: 1 as const, trashedWith: id, updatedAt: now, dirty: 1 as const })))
    notifyLocalChange()
    return { collection, entries }
  })
}

/** The undo of a delete: the collection and its bullets as they were. */
export async function restoreCollection(removed: Removed, database: NoneTaskDB = db): Promise<void> {
  const now = Date.now()
  await database.transaction('rw', database.collections, database.entries, async () => {
    await database.collections.put({ ...removed.collection, deleted: 0, trashedAt: undefined, updatedAt: now, dirty: 1 })
    await database.entries.bulkPut(removed.entries.map((e) => ({ ...e, deleted: 0 as const, trashedWith: undefined, updatedAt: now, dirty: 1 as const })))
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

/** Marks or unmarks a tracker's habit on a day (read fresh, so quick taps don't undo each other). */
export async function toggleHabitDay(id: string, habit: string, day: DayKey, database: NoneTaskDB = db): Promise<void> {
  await database.transaction('rw', database.collections, async () => {
    const row = await database.collections.get(id)
    if (!row) return
    await database.collections.put({ ...row, ticks: toggleTick(row.ticks, habit, day), updatedAt: Date.now(), dirty: 1 })
  })
  notifyLocalChange()
}
