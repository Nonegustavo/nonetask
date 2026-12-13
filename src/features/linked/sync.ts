// Keeps this device's copy of the other apps' rows (NoneFit's habits, logs and published calendar,
// NoneCash's bills and payments) up to date, and sends them what was checked off here. Same server,
// same account: NoneFit's rows are in `records`, NoneCash's in `cash_records`, each with its own push
// function, in which the newest change wins. So a habit checked here and in NoneFit ends as one log,
// and each app sees the other's change on its next sync.
import type { SupabaseClient } from '@supabase/supabase-js'
import { notifyLocalChange } from '../../db/events'
import { db, type NoneTaskDB } from '../../db/schema'
import type { DayKey } from '../../db/types'
import type { PulledRecord, RemoteRecord } from '../../sync/engine'
import { billExpenseId, occurrences, paymentId, type CashBill } from './bills'
import { habitGoal, mirrorKey, type FitHabit, type FitHabitLog, type LinkedApp, type MirrorRow } from './items'

interface AppTable {
  table: string
  push: string
  collections: string[]
}

export const APPS: Record<LinkedApp, AppTable> = {
  fit: { table: 'records', push: 'push_records', collections: ['habits', 'habitLogs', 'taskAgenda'] },
  cash: { table: 'cash_records', push: 'push_cash_records', collections: ['bills', 'billPayments'] },
}

const cursorKey = (app: LinkedApp) => `mirror:${app}`
const PAGE = 500

const toRow = (app: LinkedApp, record: Pick<RemoteRecord, 'collection' | 'id' | 'data' | 'updated_at' | 'deleted'>): MirrorRow => ({
  key: mirrorKey(app, record.collection, record.id),
  app,
  collection: record.collection,
  id: record.id,
  data: record.data ?? {},
  updatedAt: record.updated_at,
  deleted: record.deleted ? 1 : 0,
})

/** Sends what was changed here; a change made again while it was on its way stays for the next round. */
export async function pushOutbox(client: SupabaseClient, database: NoneTaskDB = db): Promise<number> {
  let pushed = 0
  for (const app of Object.keys(APPS) as LinkedApp[]) {
    const rows = await database.outbox.filter((row) => row.app === app).toArray()
    if (rows.length === 0) continue
    const { error } = await client.rpc(APPS[app].push, { items: rows.map((row) => row.record) })
    if (error) throw new Error(error.message)
    await database.transaction('rw', database.outbox, async () => {
      for (const row of rows) {
        const current = await database.outbox.get(row.key)
        if (current?.record.updated_at === row.record.updated_at) await database.outbox.delete(row.key)
      }
    })
    pushed += rows.length
  }
  return pushed
}

/** Brings what changed in the other apps since the last time, in the order the server wrote it. */
export async function pullMirror(client: SupabaseClient, database: NoneTaskDB = db): Promise<number> {
  let pulled = 0
  for (const app of Object.keys(APPS) as LinkedApp[]) {
    const { table, collections } = APPS[app]
    let cursor = Number((await database.meta.get(cursorKey(app)))?.value ?? 0)
    for (;;) {
      const { data, error } = await client
        .from(table)
        .select('collection, id, data, updated_at, deleted, rev')
        .in('collection', collections)
        .gt('rev', cursor)
        .order('rev')
        .limit(PAGE)
      if (error) throw new Error(error.message)
      const page = (data ?? []) as PulledRecord[]
      if (page.length === 0) break
      await database.transaction('rw', database.mirror, database.meta, async () => {
        for (const record of page) {
          const row = toRow(app, record)
          const local = await database.mirror.get(row.key)
          // A change made here and not yet sent is newer: it stays until the server has it.
          if (local && local.updatedAt > row.updatedAt) continue
          await database.mirror.put(row)
        }
        cursor = page[page.length - 1].rev
        await database.meta.put({ key: cursorKey(app), value: cursor })
      })
      pulled += page.length
      if (page.length < PAGE) break
    }
  }
  return pulled
}

/** Sends, then brings: after a round, the page shows what each app has. */
export async function syncLinked(client: SupabaseClient, database: NoneTaskDB = db): Promise<void> {
  await pushOutbox(client, database)
  await pullMirror(client, database)
}

/** Forgets the other apps' rows (on signing out: another account has its own). */
export async function clearMirror(database: NoneTaskDB = db): Promise<void> {
  await database.transaction('rw', database.mirror, database.outbox, database.meta, async () => {
    await database.mirror.clear()
    await database.outbox.clear()
    await database.meta.bulkDelete((Object.keys(APPS) as LinkedApp[]).map(cursorKey))
  })
}

/** Writes rows of another app here at once (the page shows the change), and queues them for the server. */
async function writeAhead(app: LinkedApp, records: RemoteRecord[], database: NoneTaskDB) {
  await database.transaction('rw', database.mirror, database.outbox, async () => {
    for (const record of records) {
      const row = toRow(app, record)
      // The expense of a paid bill only goes to NoneCash: this app doesn't keep expenses.
      if (APPS[app].collections.includes(record.collection)) await database.mirror.put(row)
      await database.outbox.put({ key: row.key, app, record })
    }
  })
  notifyLocalChange()
}

const dataOf = async <T>(database: NoneTaskDB, app: LinkedApp, collection: string, id: string): Promise<T | undefined> => {
  const row = await database.mirror.get(mirrorKey(app, collection, id))
  return row && !row.deleted ? (row.data as T) : undefined
}

/**
 * Checks a habit off for a day, or back on, as NoneFit's own tap does: the day's log with the goal
 * reached (1 for a check, the goal for a count), or with nothing. A log written here takes back a skip,
 * as logging does in NoneFit.
 */
export async function toggleHabit(habitId: string, date: DayKey, database: NoneTaskDB = db, now = Date.now()): Promise<boolean> {
  const habit = await dataOf<FitHabit>(database, 'fit', 'habits', habitId)
  if (!habit) return false
  const id = `${habitId}:${date}`
  const log = await dataOf<FitHabitLog>(database, 'fit', 'habitLogs', id)
  const goal = habitGoal(habit)
  const done = (log?.value ?? 0) >= goal
  await writeAhead('fit', [{ collection: 'habitLogs', id, data: { habitId, date, value: done ? 0 : goal }, updated_at: now, deleted: false }], database)
  return !done
}

/** The expense NoneCash makes of a paid bill (not on a card: those pay themselves and aren't paid here). */
const expenseOf = (bill: CashBill, paidOn: DayKey, amountCents: number) => ({
  date: paidOn,
  amountCents,
  description: bill.name,
  ...(bill.categoryId && { categoryId: bill.categoryId }),
  method: bill.method,
  source: 'manual',
})

/**
 * Marks a bill paid for its month, or takes the payment back, as NoneCash's "Paguei" does: the month's
 * payment and the expense it becomes, with the ids NoneCash gives them, so paying in either app ends in
 * one row. Paid today, the bill's amount (an estimate stays an estimate: NoneCash can change it).
 */
export async function toggleBill(billId: string, month: string, today: DayKey, database: NoneTaskDB = db, now = Date.now()): Promise<boolean> {
  const bill = await dataOf<CashBill>(database, 'cash', 'bills', billId)
  if (!bill) return false
  const id = paymentId(billId, month)
  const current = await database.mirror.get(mirrorKey('cash', 'billPayments', id))
  const paid = current !== undefined && !current.deleted
  const payment = paid
    ? (current.data as { paidOn: DayKey; amountCents: number })
    : { paidOn: today, amountCents: bill.amountCents * Math.max(1, occurrences(bill, month).length) }
  const record = (collection: string, recordId: string, data: Record<string, unknown>): RemoteRecord => ({
    collection,
    id: recordId,
    data,
    updated_at: now,
    deleted: paid,
  })
  await writeAhead(
    'cash',
    [
      record('billPayments', id, { billId, month, paidOn: payment.paidOn, amountCents: payment.amountCents }),
      record('expenses', billExpenseId(billId, month), expenseOf(bill, payment.paidOn, payment.amountCents)),
    ],
    database,
  )
  return !paid
}
