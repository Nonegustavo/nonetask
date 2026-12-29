import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { NoneTaskDB } from '../../db/schema'
import { addEntry, addEntryAt, editSeries, ensureRepeats, indentEntry, migrate, nudgeEntry, outdentEntry, putBack, readDaysAhead, removeFromSeries, reorderEntry, saveReflection, setEntryOptions, setRepeat, toggleDone } from './store'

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

  it('adds a bullet in the middle of its siblings and moves the later ones down', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const b = await addEntry(today, { type: 'task', text: 'B' }, undefined, db)
    const first = await addEntryAt(today, { type: 'note', text: 'antes' }, undefined, undefined, db)
    const middle = await addEntryAt(today, { type: 'task', text: 'meio' }, undefined, a.id, db)
    const under = await addEntryAt(today, { type: 'note', text: 'sob A' }, a.id, undefined, db)
    const rows = await db.entries.toArray()
    const order = (id: string) => rows.find((e) => e.id === id)?.order
    expect([first.id, a.id, middle.id, b.id].map(order)).toEqual([0, 1, 2, 3])
    expect(await db.entries.get(under.id)).toMatchObject({ parentId: a.id, order: 0, dirty: 1 })
  })

  it('checks and unchecks a task', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    await toggleDone(a.id, db)
    expect((await db.entries.get(a.id))?.status).toBe('done')
    await toggleDone(a.id, db)
    expect(await db.entries.get(a.id)).toMatchObject({ status: 'open', closedAt: undefined })
  })

  it('migrates the bullets under it too: the copies hang under the copy, the old tasks marked, the old note kept', async () => {
    const db = newDb()
    const parent = await addEntry(today, { type: 'task', text: 'Viagem' }, undefined, db)
    const note = await addEntry(today, { type: 'note', text: 'levar casaco' }, parent.id, db)
    const task = await addEntry(today, { type: 'task', text: 'comprar passagem' }, parent.id, db)
    const copy = await migrate(parent.id, tomorrow, db)
    const moved = (await db.entries.toArray()).filter((e) => e.date === tomorrow.date)
    expect(moved.map((e) => e.text).sort()).toEqual(['Viagem', 'comprar passagem', 'levar casaco'])
    expect(moved.filter((e) => e.id !== copy!.id).every((e) => e.parentId === copy!.id)).toBe(true)
    expect(await db.entries.get(task.id)).toMatchObject({ status: 'migrated', movedTo: { log: 'daily', date: tomorrow.date } })
    expect(await db.entries.get(note.id)).toMatchObject({ status: 'open' })
    expect(await db.entries.get(parent.id)).toMatchObject({ status: 'migrated', movedTo: { log: 'daily', date: tomorrow.date } })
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

  it('keeps the days the new rule still names, and brings back the ones an earlier change took', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'Regar' }, undefined, db)
    const id = (day: string) => `${a.id}~${day}`
    const ahead = async () => (await readDaysAhead('2026-12-13', '2026-12-22', db)).map((e) => e.date).sort()
    await setRepeat(a.id, { every: 'week', days: [1] }, '2026-12-13', db)
    for (const day of ['2026-12-14', '2026-12-21']) await ensureRepeats(day, db)
    await editSeries(id('2026-12-14'), { type: 'task', text: 'Regar só hoje' }, 'one', db)
    await removeFromSeries(id('2026-12-21'), 'one', db)

    // Monday goes on being named: its copy stays as it was changed, and the one deleted stays deleted.
    await setRepeat(a.id, { every: 'week', days: [1, 2] }, '2026-12-13', db)
    expect(await db.entries.get(id('2026-12-14'))).toMatchObject({ deleted: 0, text: 'Regar só hoje' })
    expect(await ahead()).toEqual(['2026-12-14', '2026-12-15', '2026-12-22'])

    // Out of the rule, and in it again.
    await setRepeat(a.id, { every: 'week', days: [2] }, '2026-12-13', db)
    expect(await ahead()).toEqual(['2026-12-15', '2026-12-22'])
    const dropped = await db.entries.get(id('2026-12-14'))
    await setRepeat(a.id, { every: 'week', days: [1, 2] }, '2026-12-13', db)
    expect(await ahead()).toEqual(['2026-12-14', '2026-12-15', '2026-12-22'])
    expect(await ensureRepeats('2026-12-14', db)).toBe(1)
    const back = await db.entries.get(id('2026-12-14'))
    expect(back).toMatchObject({ deleted: 0, status: 'open', dirty: 1 })
    // Newer than the deletion, or the sync would bring the deletion back.
    expect(back!.updatedAt).toBeGreaterThan(dropped!.updatedAt)
    expect(await ensureRepeats('2026-12-21', db)).toBe(0)
  })

  it('reads the repeating bullets of the days ahead without writing them', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'Regar' }, undefined, db)
    await setRepeat(a.id, { every: 'week', days: [1] }, '2026-12-13', db)
    await ensureRepeats('2026-12-14', db)
    expect((await readDaysAhead('2026-12-13', '2026-12-31', db)).map((e) => e.date)).toEqual(['2026-12-14', '2026-12-21', '2026-12-28'])
    expect(await db.entries.count()).toBe(2)
  })

  it('reads what a day will have without writing it, by the ids it is written with once opened', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'Regar' }, undefined, db)
    await setRepeat(a.id, { every: 'day' }, '2026-12-13', db)
    const own = await addEntry(tomorrow, { type: 'task', text: 'Banco' }, undefined, db)
    const read = async () => (await readDaysAhead('2026-12-13', '2026-12-14', db)).sort((x, y) => x.order - y.order).map((e) => [e.id, e.text])
    const before = await read()
    expect(before).toEqual([[own.id, 'Banco'], [`${a.id}~2026-12-14`, 'Regar']])
    expect(await db.entries.count()).toBe(2)
    expect(await ensureRepeats('2026-12-14', db)).toBe(1)
    expect(await read()).toEqual(before)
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

  it('reorders a bullet among its siblings, its own bullets going with it', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'A' }, undefined, db)
    const b = await addEntry(today, { type: 'task', text: 'B' }, undefined, db)
    const c = await addEntry(today, { type: 'task', text: 'C' }, undefined, db)
    const child = await addEntry(today, { type: 'note', text: 'de C' }, c.id, db)
    expect(await reorderEntry(today, c.id, 0, db)).toBe(true)
    const order = async () => (await db.entries.where('date').equals(today.date).toArray()).filter((e) => !e.parentId).sort((x, y) => x.order - y.order).map((e) => e.text)
    expect(await order()).toEqual(['C', 'A', 'B'])
    expect((await db.entries.get(child.id))?.parentId).toBe(c.id)
    await nudgeEntry(today, a.id, 1, db)
    expect(await order()).toEqual(['C', 'B', 'A'])
    expect(await nudgeEntry(today, a.id, 1, db)).toBe(false)
    expect(await reorderEntry(today, b.id, 1, db)).toBe(false)
  })

  it('deletes one day of a series, the days from one on, or all of it, and undoes it', async () => {
    const db = newDb()
    const start = { log: 'daily', date: '2026-12-14' } as const
    const s = await addEntry(start, { type: 'task', text: 'Regar' }, undefined, db)
    await setRepeat(s.id, { every: 'day' }, '2026-12-14', db)
    for (const day of ['2026-12-15', '2026-12-16', '2026-12-17']) await ensureRepeats(day, db)
    const id = (day: string) => `${s.id}~${day}`

    // Only the first bullet: the series goes on.
    await removeFromSeries(s.id, 'one', db)
    expect(await db.entries.get(s.id)).toMatchObject({ deleted: 1, repeat: { keepsGoing: true } })
    expect(await ensureRepeats('2026-12-18', db)).toBe(1)

    // From the 16th on: those copies go, and the series ends on the 15th.
    const undo = await removeFromSeries(id('2026-12-16'), 'following', db)
    expect((await db.entries.get(id('2026-12-15')))?.deleted).toBe(0)
    expect((await db.entries.get(id('2026-12-17')))?.deleted).toBe(1)
    expect((await db.entries.get(id('2026-12-18')))?.deleted).toBe(1)
    expect((await db.entries.get(s.id))?.repeat?.until).toBe('2026-12-15')
    expect(await ensureRepeats('2026-12-19', db)).toBe(0)

    await putBack(undo, db)
    expect((await db.entries.get(id('2026-12-17')))?.deleted).toBe(0)
    expect((await db.entries.get(s.id))?.repeat?.until).toBeUndefined()

    // All of it.
    await removeFromSeries(id('2026-12-15'), 'all', db)
    const rows = await db.entries.toArray()
    expect(rows.every((e) => e.deleted === 1)).toBe(true)
    expect(await ensureRepeats('2026-12-20', db)).toBe(0)
  })

  it('changes one day of a series, the days from one on, or all of them', async () => {
    const db = newDb()
    const s = await addEntry(today, { type: 'task', text: 'Regar' }, undefined, db)
    await setRepeat(s.id, { every: 'day' }, '2026-12-13', db)
    for (const day of ['2026-12-14', '2026-12-15', '2026-12-16']) await ensureRepeats(day, db)
    const id = (day: string) => `${s.id}~${day}`
    const text = async (rowId: string) => (await db.entries.get(rowId))?.text

    // Only the first bullet: the copies to come still say "Regar".
    await editSeries(s.id, { type: 'task', text: 'Regar as samambaias' }, 'one', db)
    expect(await text(s.id)).toBe('Regar as samambaias')
    expect(await text(id('2026-12-14'))).toBe('Regar')
    await ensureRepeats('2026-12-17', db)
    expect(await text(id('2026-12-17'))).toBe('Regar')

    // One copy alone.
    await editSeries(id('2026-12-14'), { type: 'task', text: 'Regar só hoje', time: '08:00' }, 'one', db)
    expect(await db.entries.get(id('2026-12-14'))).toMatchObject({ text: 'Regar só hoje', time: '08:00' })
    expect(await text(id('2026-12-15'))).toBe('Regar')

    // From the 15th on: the 15th, 16th, 17th and the days still to come; the 14th and the first stay.
    const undo = await editSeries(id('2026-12-15'), { type: 'event', text: 'Regar o jardim', time: '07:00' }, 'following', db)
    expect(await db.entries.get(id('2026-12-16'))).toMatchObject({ type: 'event', text: 'Regar o jardim', time: '07:00' })
    expect(await text(id('2026-12-14'))).toBe('Regar só hoje')
    expect(await text(s.id)).toBe('Regar as samambaias')
    await ensureRepeats('2026-12-18', db)
    expect(await db.entries.get(id('2026-12-18'))).toMatchObject({ type: 'event', text: 'Regar o jardim', time: '07:00' })

    await putBack(undo, db)
    expect(await text(id('2026-12-16'))).toBe('Regar')

    // All of them, before and after; the first bullet speaks for the series again.
    await editSeries(id('2026-12-16'), { type: 'task', text: 'Aguar' }, 'all', db)
    const rows = (await db.entries.toArray()).filter((e) => !e.deleted)
    expect(rows.every((e) => e.text === 'Aguar')).toBe(true)
    expect((await db.entries.get(s.id))?.repeat?.look).toBeUndefined()
    await ensureRepeats('2026-12-19', db)
    expect(await text(id('2026-12-19'))).toBe('Aguar')
  })
  it('hides a bullet from the future log and sets its warning time, the whole series at once', async () => {
    const db = newDb()
    const a = await addEntry(today, { type: 'task', text: 'Regar', time: '07:00' }, undefined, db)
    await setRepeat(a.id, { every: 'day' }, '2026-12-13', db)
    await ensureRepeats('2026-12-14', db)
    await setEntryOptions(`${a.id}~2026-12-14`, { offCalendar: true, remindBefore: 30 }, db)
    expect(await db.entries.get(a.id)).toMatchObject({ offCalendar: true, remindBefore: 30, dirty: 1 })
    expect(await db.entries.get(`${a.id}~2026-12-14`)).toMatchObject({ offCalendar: true, remindBefore: 30, dirty: 1 })
    // The days still to be written carry it too.
    await ensureRepeats('2026-12-15', db)
    expect(await db.entries.get(`${a.id}~2026-12-15`)).toMatchObject({ offCalendar: true, remindBefore: 30 })

    await setEntryOptions(a.id, { offCalendar: false, remindBefore: null }, db)
    for (const id of [a.id, `${a.id}~2026-12-14`, `${a.id}~2026-12-15`]) {
      const row = await db.entries.get(id)
      expect(row?.offCalendar).toBeUndefined()
      expect(row?.remindBefore).toBeUndefined()
    }
  })
})
