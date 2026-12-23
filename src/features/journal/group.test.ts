import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { NoneTaskDB } from '../../db/schema'
import type { Entry } from '../../db/types'
import { concludeAll, editAll, migrateAll, migrating, removeAll } from './group'
import { addEntry, ensureRepeats, putBack, setRepeat, setStatus } from './store'

let n = 0
const newDb = () => new NoneTaskDB(`group-${++n}`)
const today = { log: 'daily', date: '2026-12-14' } as const
const tomorrow = { log: 'daily', date: '2026-12-15' } as const
const read = async (db: NoneTaskDB, ...rows: Entry[]) => (await db.entries.bulkGet(rows.map((row) => row.id))) as Entry[]

describe('several bullets at once', () => {
  it('concludes the open tasks and events, leaves the notes, and undoes it', async () => {
    const db = newDb()
    const task = await addEntry(today, { type: 'task', text: 'Tarefa' }, undefined, db)
    const event = await addEntry(today, { type: 'event', text: 'Evento', time: '10:00' }, undefined, db)
    const note = await addEntry(today, { type: 'note', text: 'Nota' }, undefined, db)
    const dropped = await addEntry(today, { type: 'task', text: 'Riscada' }, undefined, db)
    await setStatus(dropped.id, 'cancelled', db)
    const before = await concludeAll(await read(db, task, event, note, dropped), db)
    expect((await read(db, task, event, note, dropped)).map((e) => e.status)).toEqual(['done', 'done', 'open', 'cancelled'])
    await putBack(before, db)
    expect((await read(db, task, event, note, dropped)).map((e) => e.status)).toEqual(['open', 'open', 'open', 'cancelled'])
  })

  it('deletes them to the trash, only this day of one that repeats, and undoes it', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const under = await addEntry(today, { type: 'note', text: 'sob A' }, a.id, db)
    const daily = await addEntry(today, { type: 'task', text: 'Todo dia' }, undefined, db)
    await setRepeat(daily.id, { every: 'day' } as Parameters<typeof setRepeat>[1], '2026-12-14', db)
    const before = await removeAll(await read(db, a, daily), db)
    const gone = await read(db, a, under, daily)
    expect(gone.map((e) => e.deleted)).toEqual([1, 0, 1])
    expect(gone[0].trashedAt).toBeGreaterThan(0)
    // The series goes on: tomorrow brings its bullet.
    expect(await ensureRepeats('2026-12-15', db)).toBe(1)
    await putBack(before, db)
    const back = await read(db, a, daily)
    expect(back.map((e) => [e.deleted, e.trashedAt])).toEqual([[0, undefined], [0, undefined]])
  })

  it('gives all of them a kind and signifiers, keeping what each says', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A', priority: true, marks: ['?'] }, undefined, db)
    const b = await addEntry(today, { type: 'event', text: 'B', time: '10:00' }, undefined, db)
    const before = await editAll(await read(db, a, b), { marks: { '*': true, '?': false } }, db)
    expect(await read(db, a, b)).toMatchObject([
      { type: 'task', text: 'A', priority: true, marks: undefined },
      { type: 'event', text: 'B', time: '10:00', priority: true },
    ])
    expect(before).toHaveLength(2)
    expect(await editAll(await read(db, a, b), { type: 'note', marks: {} }, db)).toHaveLength(2)
    expect((await read(db, a, b)).map((e) => [e.type, e.time])).toEqual([['note', undefined], ['note', undefined]])
    // Nothing to change: nothing written.
    expect(await editAll(await read(db, a, b), { type: 'note', marks: { '*': true } }, db)).toEqual([])
  })

  it('migrates the open ones, and one marked under another only once', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const middle = await addEntry(today, { type: 'task', text: 'meio' }, a.id, db)
    const deep = await addEntry(today, { type: 'task', text: 'fundo' }, middle.id, db)
    const done = await addEntry(today, { type: 'task', text: 'Feita' }, undefined, db)
    await setStatus(done.id, 'done', db)
    const loose = await addEntry(today, { type: 'task', text: 'Solta' }, undefined, db)
    const rows = await read(db, a, middle, deep, done, loose)
    expect(migrating(rows, rows).map((e) => e.text)).toEqual(['A', 'Solta'])
    expect(await migrateAll(rows, rows, tomorrow, db)).toBe(2)
    const there = await db.entries.where('date').equals('2026-12-15').toArray()
    expect(there.map((e) => e.text).sort()).toEqual(['A', 'Solta', 'fundo', 'meio'])
    expect((await read(db, done))[0].status).toBe('done')
  })

  it('migrates one marked under another that is marked with an unmarked one between them, once', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const middle = await addEntry(today, { type: 'task', text: 'meio' }, a.id, db)
    const deep = await addEntry(today, { type: 'task', text: 'fundo' }, middle.id, db)
    await migrateAll(await read(db, a, deep), await read(db, a, middle, deep), tomorrow, db)
    const there = await db.entries.where('date').equals('2026-12-15').toArray()
    expect(there.map((e) => e.text).sort()).toEqual(['A', 'fundo', 'meio'])
  })
})
