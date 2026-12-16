import { notifyLocalChange } from '../../db/events'
import { db, type NoneTaskDB } from '../../db/schema'
import type { Collection, Entry, Media } from '../../db/types'
import { byOrder, isOn, nextOrder, placeOf, type JournalPage } from '../journal/logic'

/** How long a deleted thing waits in the trash before it's gone for good. */
export const TRASH_DAYS = 30
const DAY = 24 * 60 * 60 * 1000

/** What the trash holds, the newest first. */
export interface Trash {
  entries: Entry[]
  collections: Collection[]
  media: Media[]
}

const inTrash = <T extends { deleted: 0 | 1; trashedAt?: number }>(row: T): boolean => row.deleted === 1 && row.trashedAt !== undefined
const newest = <T extends { trashedAt?: number }>(a: T, b: T) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0)

export async function readTrash(database: NoneTaskDB = db): Promise<Trash> {
  const [entries, collections, media] = await Promise.all([
    database.entries.filter(inTrash).toArray(),
    database.collections.filter(inTrash).toArray(),
    database.media.filter(inTrash).toArray(),
  ])
  return { entries: entries.sort(newest), collections: collections.sort(newest), media: media.sort(newest) }
}

/** Days left before a thing in the trash is gone for good (at least 0). */
export const daysLeft = (trashedAt: number, now = Date.now()): number => Math.max(0, Math.ceil((trashedAt + TRASH_DAYS * DAY - now) / DAY))

/**
 * A bullet back where it was. When the bullet it hung under isn't on the page any more, it comes back
 * at the page's top level, at the end.
 */
export async function restoreEntry(id: string, database: NoneTaskDB = db): Promise<void> {
  await database.transaction('rw', database.entries, async () => {
    const entry = await database.entries.get(id)
    if (!entry) return
    const parent = entry.parentId ? await database.entries.get(entry.parentId) : undefined
    const keepsParent = !!parent && !parent.deleted
    const page = (await database.entries.toArray()).filter((e) => !e.deleted && e.log === entry.log && e.date === entry.date && e.month === entry.month && e.collection === entry.collection)
    await database.entries.put({
      ...entry,
      deleted: 0,
      trashedAt: undefined,
      ...(!keepsParent && { parentId: undefined, order: nextOrder(page.filter((e) => !e.parentId)) }),
      updatedAt: Date.now(),
      dirty: 1,
    })
  })
  notifyLocalChange()
}

/** A bullet out of the trash and onto another page (at its end), instead of where it was. */
export async function moveFromTrash(id: string, to: JournalPage, database: NoneTaskDB = db): Promise<void> {
  await database.transaction('rw', database.entries, async () => {
    const entry = await database.entries.get(id)
    if (!entry) return
    const top = (await database.entries.toArray()).filter((e) => isOn(e, to) && !e.parentId).sort(byOrder)
    const { date: _d, month: _m, collection: _c, ...rest } = entry
    await database.entries.put({ ...rest, ...placeOf(to), parentId: undefined, order: nextOrder(top), deleted: 0, trashedAt: undefined, updatedAt: Date.now(), dirty: 1 })
  })
  notifyLocalChange()
}

/** A collection back in the index, with the bullets it had when it was deleted. */
export async function restoreCollectionFromTrash(id: string, database: NoneTaskDB = db): Promise<void> {
  const now = Date.now()
  await database.transaction('rw', database.collections, database.entries, async () => {
    const collection = await database.collections.get(id)
    if (!collection) return
    await database.collections.put({ ...collection, deleted: 0, trashedAt: undefined, updatedAt: now, dirty: 1 })
    const entries = await database.entries.where('collection').equals(id).filter((e) => e.trashedWith === id).toArray()
    await database.entries.bulkPut(entries.map((e) => ({ ...e, deleted: 0 as const, trashedWith: undefined, updatedAt: now, dirty: 1 as const })))
  })
  notifyLocalChange()
}

/** An attachment back in the attachments area. */
export async function restoreMedia(id: string, database: NoneTaskDB = db): Promise<void> {
  await database.media.update(id, { deleted: 0, trashedAt: undefined, updatedAt: Date.now(), dirty: 1 })
  notifyLocalChange()
}

/**
 * Gone for good: out of the trash, and what it said is erased (it stays deleted, so the deletion still
 * reaches the other devices). A collection takes its bullets with it; a photo or an audio, its bytes.
 */
export async function forget(kind: 'entry' | 'collection' | 'media', ids: string[], database: NoneTaskDB = db): Promise<void> {
  if (ids.length === 0) return
  const now = Date.now()
  const erased = { trashedAt: undefined, trashedWith: undefined, updatedAt: now, dirty: 1 as const }
  await database.transaction('rw', database.entries, database.collections, database.media, database.blobs, async () => {
    if (kind === 'entry') {
      const rows = (await database.entries.bulkGet(ids)).filter((r): r is Entry => !!r)
      await database.entries.bulkPut(rows.map((r) => ({ ...r, ...erased, text: '', attach: undefined, note: undefined })))
    } else if (kind === 'collection') {
      const rows = (await database.collections.bulkGet(ids)).filter((r): r is Collection => !!r)
      await database.collections.bulkPut(rows.map((r) => ({ ...r, ...erased, title: '', cover: undefined })))
      const entries = await database.entries.filter((e) => !!e.trashedWith && ids.includes(e.trashedWith)).toArray()
      await database.entries.bulkPut(entries.map((r) => ({ ...r, ...erased, text: '', attach: undefined, note: undefined })))
    } else {
      const rows = (await database.media.bulkGet(ids)).filter((r): r is Media => !!r)
      // The file leaves the storage on the next sync (its path stays to know which one).
      await database.media.bulkPut(rows.map((r) => ({ ...r, ...erased, name: undefined, drawing: undefined, gone: true as const })))
      await database.blobs.bulkDelete(ids)
    }
  })
  notifyLocalChange()
}

/** Forgets what has been in the trash for more than 30 days. Run when the app opens. */
export async function purgeTrash(now = Date.now(), database: NoneTaskDB = db): Promise<void> {
  const old = <T extends { deleted: 0 | 1; trashedAt?: number }>(row: T) => inTrash(row) && now - row.trashedAt! > TRASH_DAYS * DAY
  const ids = <T extends { id: string }>(rows: T[]) => rows.map((r) => r.id)
  await forget('entry', ids(await database.entries.filter(old).toArray()), database)
  await forget('collection', ids(await database.collections.filter(old).toArray()), database)
  await forget('media', ids(await database.media.filter(old).toArray()), database)
}
