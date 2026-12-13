import 'fake-indexeddb/auto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { NoneTaskDB } from '../../db/schema'
import type { PulledRecord, RemoteRecord } from '../../sync/engine'
import { linkedItems, mirrorOf } from './items'
import { pullMirror, pushOutbox, syncLinked, toggleBill, toggleHabit } from './sync'

let n = 0
const newDb = () => new NoneTaskDB(`linked-${++n}`)

/** The server's two tables, behind the few calls the sync makes, with the newest change winning. */
function fakeServer() {
  const tables: Record<string, (PulledRecord & { rev: number })[]> = { records: [], cash_records: [] }
  let rev = 0
  const pushTo = (table: string, items: RemoteRecord[]) => {
    for (const item of items) {
      const rows = tables[table]
      const at = rows.findIndex((r) => r.collection === item.collection && r.id === item.id)
      if (at >= 0 && rows[at].updated_at >= item.updated_at) continue
      const next = { ...item, rev: ++rev }
      if (at >= 0) rows.splice(at, 1)
      rows.push(next)
    }
  }
  const pushes: { fn: string; items: RemoteRecord[] }[] = []
  const client = {
    rpc: async (fn: string, { items }: { items: RemoteRecord[] }) => {
      pushes.push({ fn, items })
      pushTo(fn === 'push_records' ? 'records' : 'cash_records', items)
      return { error: null }
    },
    from: (table: string) => {
      const query = { collections: [] as string[], after: 0, limit: 1000 }
      const chain = {
        select: () => chain,
        in: (_: string, values: string[]) => ((query.collections = values), chain),
        gt: (_: string, value: number) => ((query.after = value), chain),
        order: () => chain,
        limit: (value: number) => {
          query.limit = value
          const data = tables[table]
            .filter((r) => query.collections.includes(r.collection) && r.rev > query.after)
            .sort((a, b) => a.rev - b.rev)
            .slice(0, query.limit)
          return Promise.resolve({ data, error: null })
        },
      }
      return chain
    },
  }
  return { client: client as unknown as SupabaseClient, tables, pushes, pushTo }
}

const habit = { collection: 'habits', id: 'h1', data: { name: 'Beber água', kind: 'count', target: 8, unit: 'copos', polarity: 'good', startDate: '2026-12-01' }, updated_at: 1, deleted: false }
const bill = { collection: 'bills', id: 'b1', data: { name: 'Aluguel', amountCents: 150000, method: 'pix', categoryId: 'casa', recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 10 }, start: '2026-01-10' }, updated_at: 1, deleted: false }

describe('the other apps, kept here', () => {
  it('pulls only the collections the page needs, from where it stopped', async () => {
    const db = newDb()
    const server = fakeServer()
    server.pushTo('records', [habit, { collection: 'foodLogs', id: 'f', data: {}, updated_at: 1, deleted: false }])
    server.pushTo('cash_records', [bill, { collection: 'expenses', id: 'e', data: {}, updated_at: 1, deleted: false }])
    expect(await pullMirror(server.client, db)).toBe(2)
    expect((await db.mirror.toArray()).map((r) => r.key).sort()).toEqual(['cash/bills/b1', 'fit/habits/h1'])
    expect(await pullMirror(server.client, db)).toBe(0)
  })

  it('checks a habit here and in NoneFit, and back', async () => {
    const db = newDb()
    const server = fakeServer()
    server.pushTo('records', [habit])
    await pullMirror(server.client, db)
    expect(await toggleHabit('h1', '2026-12-13', db, 100)).toBe(true)
    // At once on the page, before the server has it.
    expect(linkedItems('2026-12-13', '2026-12-13', mirrorOf(await db.mirror.toArray()))[0].state).toBe('done')
    await syncLinked(server.client, db)
    expect(server.pushes[0]).toMatchObject({ fn: 'push_records', items: [{ collection: 'habitLogs', id: 'h1:2026-12-13', data: { habitId: 'h1', date: '2026-12-13', value: 8 } }] })
    expect(await db.outbox.count()).toBe(0)
    expect(await toggleHabit('h1', '2026-12-13', db, 200)).toBe(false)
    await syncLinked(server.client, db)
    expect(server.tables.records.find((r) => r.id === 'h1:2026-12-13')?.data).toMatchObject({ value: 0 })
  })

  it("takes NoneFit's newer log, and keeps a change made here until it's sent", async () => {
    const db = newDb()
    const server = fakeServer()
    server.pushTo('records', [habit])
    await pullMirror(server.client, db)
    await toggleHabit('h1', '2026-12-13', db, 100)
    // NoneFit wrote the same day earlier: the change here is newer and stays.
    server.pushTo('records', [{ collection: 'habitLogs', id: 'h1:2026-12-13', data: { habitId: 'h1', date: '2026-12-13', value: 3 }, updated_at: 50, deleted: false }])
    await pullMirror(server.client, db)
    expect((await db.mirror.get('fit/habitLogs/h1:2026-12-13'))?.data).toMatchObject({ value: 8 })
    await syncLinked(server.client, db)
    // Then NoneFit changes it again, later: that one shows here.
    server.pushTo('records', [{ collection: 'habitLogs', id: 'h1:2026-12-13', data: { habitId: 'h1', date: '2026-12-13', value: 5 }, updated_at: 300, deleted: false }])
    await pullMirror(server.client, db)
    expect((await db.mirror.get('fit/habitLogs/h1:2026-12-13'))?.data).toMatchObject({ value: 5 })
  })

  it("pays a bill as NoneCash's Paguei does, and takes it back", async () => {
    const db = newDb()
    const server = fakeServer()
    server.pushTo('cash_records', [bill])
    await pullMirror(server.client, db)
    expect(await toggleBill('b1', '2026-12', '2026-12-11', db, 100)).toBe(true)
    await pushOutbox(server.client, db)
    const sent = server.pushes[0]
    expect(sent.fn).toBe('push_cash_records')
    expect(sent.items).toEqual([
      { collection: 'billPayments', id: 'b1:2026-12', data: { billId: 'b1', month: '2026-12', paidOn: '2026-12-11', amountCents: 150000 }, updated_at: 100, deleted: false },
      {
        collection: 'expenses',
        id: 'bill:b1:2026-12',
        data: { date: '2026-12-11', amountCents: 150000, description: 'Aluguel', categoryId: 'casa', method: 'pix', source: 'manual' },
        updated_at: 100,
        deleted: false,
      },
    ])
    // The expense goes to NoneCash only; this app doesn't keep it.
    expect(await db.mirror.get('cash/expenses/bill:b1:2026-12')).toBeUndefined()
    expect(await toggleBill('b1', '2026-12', '2026-12-12', db, 200)).toBe(false)
    await pushOutbox(server.client, db)
    // Taken back: both deleted, with what they said, as NoneCash does.
    expect(server.pushes[1].items.map((i) => [i.id, i.deleted, i.data.paidOn ?? i.data.date])).toEqual([
      ['b1:2026-12', true, '2026-12-11'],
      ['bill:b1:2026-12', true, '2026-12-11'],
    ])
  })

  it('keeps the change when the server is out of reach, and sends it later', async () => {
    const db = newDb()
    const server = fakeServer()
    server.pushTo('records', [habit])
    await pullMirror(server.client, db)
    await toggleHabit('h1', '2026-12-13', db, 100)
    const failing = { rpc: async () => ({ error: { message: 'offline' } }) } as unknown as SupabaseClient
    await expect(pushOutbox(failing, db)).rejects.toThrow('offline')
    expect(await db.outbox.count()).toBe(1)
    await pushOutbox(server.client, db)
    expect(await db.outbox.count()).toBe(0)
  })
})
