import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { NoneTaskDB } from '../../db/schema'
import { pageRows } from '../../db/pages'
import { addEntry, migrate } from '../journal/store'
import { isOn } from '../journal/logic'
import { archiveCollection, createCollection, deleteCollection, indexOrder, moveCollection, openCounts, placeAmongAll, renameCollection, restoreCollection, updateCollection } from './store'
import { BUILT_IN, modelOf } from './templates'

let n = 0
const newDb = () => new NoneTaskDB(`collections-${++n}`)

describe('collections', () => {
  it('are created at the end of the index, renamed, and marked for sync', async () => {
    const db = newDb()
    const a = await createCollection(' Leituras ', undefined, db)
    const b = await createCollection('Mudança', undefined, db)
    await renameCollection(a.id, 'Livros', db)
    const index = indexOrder(await db.collections.toArray())
    expect(index.map((c) => c.title)).toEqual(['Livros', 'Mudança'])
    expect(index.map((c) => c.order)).toEqual([0, 1])
    expect(await db.collections.get(b.id)).toMatchObject({ dirty: 1, deleted: 0 })
  })

  it('are dropped among the listed ones, the archived ones keeping their places', async () => {
    const db = newDb()
    const made = []
    for (const title of ['Livros', 'Horta', 'Viagem', 'Receitas']) made.push(await createCollection(title, undefined, db))
    const [books, garden, , recipes] = made
    await archiveCollection(garden.id, true, db)
    const read = async () => indexOrder(await db.collections.toArray())
    const titles = async (archived = true) => indexOrder(await db.collections.toArray(), archived).map((c) => c.title)
    const drop = async (id: string, index: number) => {
      const all = await read()
      await moveCollection(id, placeAmongAll(all, all.filter((c) => !c.archived), id, index), db)
    }
    // "Receitas" before the second of the others listed (Livros, Viagem).
    await drop(recipes.id, 1)
    expect(await titles(false)).toEqual(['Livros', 'Receitas', 'Viagem'])
    expect(await titles()).toEqual(['Livros', 'Horta', 'Receitas', 'Viagem'])
    // "Livros" after the last one listed.
    await drop(books.id, 2)
    expect(await titles(false)).toEqual(['Receitas', 'Viagem', 'Livros'])
    expect(await titles()).toEqual(['Horta', 'Receitas', 'Viagem', 'Livros'])
    // And back to the top.
    await drop(books.id, 0)
    expect(await titles()).toEqual(['Horta', 'Livros', 'Receitas', 'Viagem'])
  })

  it('keep their own bullets, apart from the days and months', async () => {
    const db = newDb()
    const books = await createCollection('Livros', undefined, db)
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
    const books = await createCollection('Livros', undefined, db)
    const entry = await addEntry({ log: 'collection', collection: books.id }, { type: 'task', text: 'Comprar o livro' }, undefined, db)
    await migrate(entry.id, { log: 'daily', date: '2026-12-17' }, db)
    const rows = await db.entries.toArray()
    expect(rows.find((e) => e.id === entry.id)?.status).toBe('migrated')
    expect(rows.find((e) => e.id !== entry.id)).toMatchObject({ log: 'daily', date: '2026-12-17', status: 'open' })
  })

  it('go with their bullets when deleted, and come back with them', async () => {
    const db = newDb()
    const books = await createCollection('Livros', undefined, db)
    const entry = await addEntry({ log: 'collection', collection: books.id }, { type: 'note', text: 'Duna' }, undefined, db)
    const removed = await deleteCollection(books.id, db)
    expect(indexOrder(await db.collections.toArray())).toEqual([])
    expect((await db.entries.get(entry.id))?.deleted).toBe(1)
    await restoreCollection(removed!, db)
    expect(indexOrder(await db.collections.toArray()).map((c) => c.title)).toEqual(['Livros'])
    expect((await db.entries.get(entry.id))?.deleted).toBe(0)
  })

  it('start from a model, with its bullets open and its habits new', async () => {
    const db = newDb()
    const trip = await createCollection('Lisboa', BUILT_IN.find((m) => m.key === 'viagem'), db)
    expect(trip.hint).toBe('Algo para resolver ou levar')
    const bullets = (await pageRows({ log: 'collection', collection: trip.id }, db)).sort((a, b) => a.order - b.order)
    expect(bullets.map((e) => e.text)).toEqual(['Passagens', 'Hospedagem', 'Documentos', 'Seguro viagem', 'Roteiro', 'Mala'])
    expect(bullets.every((e) => e.status === 'open' && e.type === 'task' && e.dirty === 1)).toBe(true)

    // A collection of one's own as a model: its bullets (under one another) and habits, open again.
    const own = await createCollection('Mudança', { title: 'x', kind: 'tracker', habits: ['Caixas'] }, db)
    const parent = await addEntry({ log: 'collection', collection: own.id }, { type: 'task', text: 'Sala' }, undefined, db)
    const child = await addEntry({ log: 'collection', collection: own.id }, { type: 'task', text: 'Livros' }, parent.id, db)
    await db.entries.update(child.id, { status: 'done' })
    await updateCollection(own.id, { template: true, ticks: { [(await db.collections.get(own.id))!.habits![0].id]: ['2026-12-01'] } }, db)
    const model = modelOf((await db.collections.get(own.id))!, await db.entries.toArray())
    const copy = await createCollection('Mudança 2', model, db)
    expect(copy).toMatchObject({ kind: 'tracker' })
    expect(copy.ticks).toBeUndefined()
    expect(copy.habits?.map((h) => h.name)).toEqual(['Caixas'])
    expect(copy.habits?.[0].id).not.toBe((await db.collections.get(own.id))!.habits![0].id)
    const rows = await pageRows({ log: 'collection', collection: copy.id }, db)
    const sala = rows.find((e) => e.text === 'Sala')!
    expect(rows.find((e) => e.text === 'Livros')).toMatchObject({ parentId: sala.id, status: 'open' })
  })
})

