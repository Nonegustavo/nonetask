import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { NoneTaskDB } from '../../db/schema'
import { pageRows } from '../../db/pages'
import { addEntry, migrate } from '../journal/store'
import { isOn } from '../journal/logic'
import { createCollection, deleteCollection, indexOrder, openCounts, renameCollection, restoreCollection } from './store'

let n = 0
const newDb = () => new NoneTaskDB(`collections-${++n}`)

describe('collections', () => {
  it('are created at the end of the index, renamed, and marked for sync', async () => {
    const db = newDb()
    const a = await createCollection(' Leituras ', db)
    const b = await createCollection('Mudança', db)
    await renameCollection(a.id, 'Livros', db)
    const index = indexOrder(await db.collections.toArray())
    expect(index.map((c) => c.title)).toEqual(['Livros', 'Mudança'])
    expect(index.map((c) => c.order)).toEqual([0, 1])
    expect(await db.collections.get(b.id)).toMatchObject({ dirty: 1, deleted: 0 })
  })

  it('keep their own bullets, apart from the days and months', async () => {
    const db = newDb()
    const books = await createCollection('Livros', db)
    const page = { log: 'collection', collection: books.id } as const
    const entry = await addEntry(page, { type: 'task', text: 'Ler o livro' }, undefined, db)
    expect(entry).toMatchObject({ log: 'collection', collection: books.id })
    expect(entry.date).toBeUndefined()
    expect((await pageRows(page, db)).filter((e) => isOn(e, page)).map((e) => e.text)).toEqual(['Ler o livro'])
    expect(isOn(entry, { log: 'monthly', month: '2026-12' })).toBe(false)
    expect(openCounts(await db.entries.toArray()).get(books.id)).toBe(1)
  })

  it('send a task to a day, leaving it marked as carried', async () => {
    const db = newDb()
    const books = await createCollection('Livros', db)
    const entry = await addEntry({ log: 'collection', collection: books.id }, { type: 'task', text: 'Comprar o livro' }, undefined, db)
    await migrate(entry.id, { log: 'daily', date: '2026-12-17' }, db)
    const rows = await db.entries.toArray()
    expect(rows.find((e) => e.id === entry.id)?.status).toBe('migrated')
    expect(rows.find((e) => e.id !== entry.id)).toMatchObject({ log: 'daily', date: '2026-12-17', status: 'open' })
  })

  it('go with their bullets when deleted, and come back with them', async () => {
    const db = newDb()
    const books = await createCollection('Livros', db)
    const entry = await addEntry({ log: 'collection', collection: books.id }, { type: 'note', text: 'Duna' }, undefined, db)
    const removed = await deleteCollection(books.id, db)
    expect(indexOrder(await db.collections.toArray())).toEqual([])
    expect((await db.entries.get(entry.id))?.deleted).toBe(1)
    await restoreCollection(removed!, db)
    expect(indexOrder(await db.collections.toArray()).map((c) => c.title)).toEqual(['Livros'])
    expect((await db.entries.get(entry.id))?.deleted).toBe(0)
  })
})
