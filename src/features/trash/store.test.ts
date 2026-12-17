import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { remove } from '../../db/repo'
import { NoneTaskDB } from '../../db/schema'
import { createCollection, deleteCollection } from '../collections/store'
import { addEntry } from '../journal/store'
import { daysLeft, forget, moveFromTrash, purgeTrash, readTrash, restoreCollectionFromTrash, restoreEntry } from './store'

let n = 0
const newDb = () => new NoneTaskDB(`trash-${++n}`)
const today = { log: 'daily', date: '2026-12-16' } as const
const DAY = 24 * 60 * 60 * 1000

describe('trash', () => {
  it('keeps a deleted bullet, and puts it back where it was (at the top when its parent is gone)', async () => {
    const db = newDb()
    const parent = await addEntry(today, { type: 'task', text: 'Pai' }, undefined, db)
    const child = await addEntry(today, { type: 'note', text: 'Filho' }, parent.id, db)
    await remove(db.entries, child.id)
    await remove(db.entries, parent.id)
    expect((await readTrash(db)).entries.map((e) => e.text).sort()).toEqual(['Filho', 'Pai'])
    await restoreEntry(child.id, db)
    const back = await db.entries.get(child.id)
    expect(back).toMatchObject({ deleted: 0 })
    expect([back?.parentId, back?.trashedAt]).toEqual([undefined, undefined])
  })

  it('moves a bullet out of the trash to another page', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    await remove(db.entries, a.id)
    await moveFromTrash(a.id, { log: 'monthly', month: '2027-01' }, db)
    const moved = await db.entries.get(a.id)
    expect(moved).toMatchObject({ deleted: 0, log: 'monthly', month: '2027-01' })
    expect(moved?.date).toBeUndefined()
  })

  it('brings a collection back with its bullets', async () => {
    const db = newDb()
    const c = await createCollection('Livros', undefined, db)
    const e = await addEntry({ log: 'collection', collection: c.id }, { type: 'task', text: 'Ler' }, undefined, db)
    await deleteCollection(c.id, db)
    expect((await readTrash(db)).collections.map((x) => x.title)).toEqual(['Livros'])
    expect((await readTrash(db)).entries).toEqual([])
    await restoreCollectionFromTrash(c.id, db)
    expect(await db.entries.get(e.id)).toMatchObject({ deleted: 0 })
    expect(await db.collections.get(c.id)).toMatchObject({ deleted: 0 })
  })

  it('forgets after 30 days: out of the trash, its words erased, still deleted', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'Velho' }, undefined, db)
    await remove(db.entries, a.id)
    await purgeTrash(Date.now() + 29 * DAY, db)
    expect((await readTrash(db)).entries).toHaveLength(1)
    await purgeTrash(Date.now() + 31 * DAY, db)
    expect((await readTrash(db)).entries).toHaveLength(0)
    expect(await db.entries.get(a.id)).toMatchObject({ deleted: 1, text: '' })
  })

  it('forgets at once when asked', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'X' }, undefined, db)
    await remove(db.entries, a.id)
    await forget('entry', [a.id], db)
    expect((await readTrash(db)).entries).toHaveLength(0)
  })

  it('counts the days left', () => {
    expect(daysLeft(0, 0)).toBe(30)
    expect(daysLeft(0, 29.5 * DAY)).toBe(1)
    expect(daysLeft(0, 31 * DAY)).toBe(0)
  })
})
