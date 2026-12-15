import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { NoneTaskDB } from '../../db/schema'
import { addEntry, ensureRepeats, indentEntry, migrate, outdentEntry, saveReflection, setRepeat, toggleDone } from './store'

let n = 0
const newDb = () => new NoneTaskDB(`store-${++n}`)
const today = { log: 'daily', date: '2026-12-13' } as const
const tomorrow = { log: 'daily', date: '2026-12-14' } as const

describe('journal store', () => {
  it('adds bullets at the end of the page and marks them for sync', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const b = await addEntry(today, { type: 'note', text: 'B' }, undefined, db)
    expect([a.order, b.order]).toEqual([0, 1])
    expect(await db.entries.get(b.id)).toMatchObject({ log: 'daily', date: '2026-12-13', status: 'open', dirty: 1, migrationCount: 0 })
  })

  it('checks and unchecks a task', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    await toggleDone(a.id, db)
    expect((await db.entries.get(a.id))?.status).toBe('done')
    await toggleDone(a.id, db)
    expect(await db.entries.get(a.id)).toMatchObject({ status: 'open', closedAt: undefined })
  })

  it('migrates by copying: the old bullet stays, marked, and the copy goes at the end of the new page', async () => {
    const db = newDb()
    await addEntry(tomorrow, { type: 'task', text: 'já lá' }, undefined, db)
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const copy = await migrate(a.id, tomorrow, db)
    const again = await migrate(copy!.id, { log: 'future', month: '2027-02' }, db)

    expect(await db.entries.get(a.id)).toMatchObject({ status: 'migrated', date: '2026-12-13' })
    expect(await db.entries.get(copy!.id)).toMatchObject({ status: 'scheduled', date: '2026-12-14', order: 1, originId: a.id })
    // A month ahead is that month's own list.
    expect(again).toMatchObject({ log: 'monthly', month: '2027-02', originId: a.id, migratedFromId: copy!.id, migrationCount: 2 })
    expect(await db.entries.count()).toBe(4)
  })

  it('nests and unnests on the page', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const b = await addEntry(today, { type: 'task', text: 'B' }, undefined, db)
    expect(await indentEntry(today, a.id, db)).toBe(false)
    expect(await indentEntry(today, b.id, db)).toBe(true)
    expect((await db.entries.get(b.id))?.parentId).toBe(a.id)
    expect(await outdentEntry(today, b.id, db)).toBe(true)
    expect(await db.entries.get(b.id)).toMatchObject({ parentId: undefined, order: 1 })
  })

  it('keeps one review text per day', async () => {
    const db = newDb()
    await saveReflection({ date: '2026-12-13' }, 'bom dia', undefined, db)
    await saveReflection({ date: '2026-12-13' }, 'dia cheio', undefined, db)
    expect(await db.reflections.toArray()).toEqual([expect.objectContaining({ id: 'day:2026-12-13', text: 'dia cheio' })])
  })

  it('writes a repeating task on the days it falls, once, and keeps a deleted copy deleted', async () => {
    const db = newDb()
    await addEntry(tomorrow, { type: 'note', text: 'já lá' }, undefined, db)
    const a = await addEntry(today, { type: 'task', text: 'Regar', time: '07:00' }, undefined, db)
    await setRepeat(a.id, { every: 'day' }, '2026-12-13', db)
    expect((await db.entries.get(a.id))?.repeat).toEqual({ every: 'day', from: '2026-12-13' })

    expect(await ensureRepeats('2026-12-13', db)).toBe(0)
    expect(await ensureRepeats('2026-12-14', db)).toBe(1)
    expect(await ensureRepeats('2026-12-14', db)).toBe(0)
    expect(await db.entries.get(`${a.id}~2026-12-14`)).toMatchObject({ text: 'Regar', time: '07:00', order: 1, seriesId: a.id, status: 'open', dirty: 1 })
    // As old as a version can be, so a copy another device already ticked wins over this one.
    expect((await db.entries.get(`${a.id}~2026-12-14`))?.updatedAt).toBe(1)

    await db.entries.update(`${a.id}~2026-12-14`, { deleted: 1 })
    expect(await ensureRepeats('2026-12-14', db)).toBe(0)
  })

  it('changing or stopping a series from a copy drops the open copies ahead', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'Regar' }, undefined, db)
    await setRepeat(a.id, { every: 'day' }, '2026-12-13', db)
    await ensureRepeats('2026-12-14', db)
    await ensureRepeats('2026-12-15', db)
    await toggleDone(`${a.id}~2026-12-15`, db)
    await setRepeat(`${a.id}~2026-12-14`, undefined, '2026-12-13', db)
    expect((await db.entries.get(a.id))?.repeat).toBeUndefined()
    expect((await db.entries.get(`${a.id}~2026-12-14`))?.deleted).toBe(1)
    // What was already done stays.
    expect((await db.entries.get(`${a.id}~2026-12-15`))?.deleted).toBe(0)
    expect(await ensureRepeats('2026-12-16', db)).toBe(0)
  })
})
