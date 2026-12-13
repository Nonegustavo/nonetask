import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alive, patch, remove, save, type Draft } from '../db/repo'
import { NoneTaskDB, SETTINGS_ID } from '../db/schema'
import type { Entry } from '../db/types'
import {
  batches,
  countPending,
  pullChanges,
  pushChanges,
  syncOnce,
  type PulledRecord,
  type Remote,
  type RemoteRecord,
} from './engine'

/** In-memory stand-in for the `task_records` table and the `push_task_records` function. */
class MemoryRemote implements Remote {
  rows = new Map<string, PulledRecord>()
  private rev = 0

  async push(records: RemoteRecord[]) {
    for (const record of records) {
      const key = `${record.collection}/${record.id}`
      const current = this.rows.get(key)
      if (current && current.updated_at >= record.updated_at) continue
      this.rows.set(key, { ...structuredClone(record), rev: ++this.rev })
    }
  }

  async pull(afterRev: number, limit: number) {
    return [...this.rows.values()]
      .filter((record) => record.rev > afterRev)
      .sort((a, b) => a.rev - b.rev)
      .slice(0, limit)
      .map((record) => structuredClone(record))
  }
}

let devices = 0
const newDevice = () => new NoneTaskDB(`device-${++devices}`)

const task = (text: string): Draft<Entry> => ({
  type: 'task',
  text,
  log: 'daily',
  date: '2026-11-02',
  status: 'open',
  order: 0,
  migrationCount: 0,
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1_000)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('sync', () => {
  it('copies a new row to the other device and clears the dirty flag', async () => {
    const remote = new MemoryRemote()
    const a = newDevice()
    const b = newDevice()
    const row = await save(a.entries, task('Ligar para o banco'))

    await syncOnce(a, remote)
    await syncOnce(b, remote)

    expect(await b.entries.get(row.id)).toMatchObject({ text: 'Ligar para o banco', dirty: 0, deleted: 0 })
    expect(await countPending(a)).toBe(0)
  })

  it('keeps the newest edit when both devices change the same row', async () => {
    const remote = new MemoryRemote()
    const a = newDevice()
    const b = newDevice()
    const row = await save(a.entries, task('A'))
    await syncOnce(a, remote)
    await syncOnce(b, remote)

    vi.setSystemTime(2_000)
    await patch(a.entries, row.id, { text: 'v81' })
    vi.setSystemTime(3_000)
    await patch(b.entries, row.id, { text: 'v79' })
    await syncOnce(a, remote)
    await syncOnce(b, remote)
    await syncOnce(a, remote)

    expect((await a.entries.get(row.id))?.text).toBe('v79')
    expect((await b.entries.get(row.id))?.text).toBe('v79')
  })

  it('does not let an older server version overwrite a newer local edit', async () => {
    const remote = new MemoryRemote()
    const a = newDevice()
    const b = newDevice()
    const row = await save(a.entries, task('A'))
    await syncOnce(a, remote)
    await syncOnce(b, remote)

    vi.setSystemTime(3_000)
    await patch(b.entries, row.id, { text: 'v79' })
    vi.setSystemTime(2_000)
    await patch(a.entries, row.id, { text: 'v81' })
    await syncOnce(a, remote)
    await pullChanges(b, remote)

    expect(await b.entries.get(row.id)).toMatchObject({ text: 'v79', dirty: 1 })
    await pushChanges(b, remote)
    expect(remote.rows.get(`entries/${row.id}`)?.data.text).toBe('v79')
  })

  it('propagates deletions', async () => {
    const remote = new MemoryRemote()
    const a = newDevice()
    const b = newDevice()
    const row = await save(a.entries, task('A'))
    await syncOnce(a, remote)
    await syncOnce(b, remote)

    vi.setSystemTime(2_000)
    await remove(a.entries, row.id)
    await syncOnce(a, remote)
    await syncOnce(b, remote)

    expect((await b.entries.get(row.id))?.deleted).toBe(1)
    expect(alive(await b.entries.toArray())).toHaveLength(0)
  })

  it('keeps a row dirty when it changes while its push is in flight', async () => {
    const remote = new MemoryRemote()
    const a = newDevice()
    const row = await save(a.entries, task('A'))
    const slowRemote: Remote = {
      async push(records) {
        vi.setSystemTime(5_000)
        await patch(a.entries, row.id, { text: 'v85' })
        await remote.push(records)
      },
      pull: (afterRev, limit) => remote.pull(afterRev, limit),
    }

    await syncOnce(a, slowRemote)
    expect(await a.entries.get(row.id)).toMatchObject({ text: 'v85', dirty: 1 })

    await syncOnce(a, remote)
    expect(await countPending(a)).toBe(0)
    expect(remote.rows.get(`entries/${row.id}`)?.data.text).toBe('v85')
  })

  it('splits a push so large rows travel in several requests', async () => {
    const remote = new MemoryRemote()
    const sizes: number[] = []
    const counting: Remote = {
      async push(records) {
        sizes.push(records.length)
        await remote.push(records)
      },
      pull: (afterRev, limit) => remote.pull(afterRev, limit),
    }
    const a = newDevice()
    // About 120 kB of JSON each: a long pasted text, say.
    const text = '1,'.repeat(60_000)
    for (let i = 0; i < 12; i++) await save(a.reflections, { id: `day:2026-11-${10 + i}`, date: `2026-11-${10 + i}`, text })

    await pushChanges(a, counting)

    expect(sizes.length).toBeGreaterThan(1)
    expect(sizes.reduce((sum, n) => sum + n, 0)).toBe(12)
    expect(await countPending(a)).toBe(0)
  })

  it('merges the review of one day written on two devices into one row', async () => {
    const remote = new MemoryRemote()
    const a = newDevice()
    const b = newDevice()
    const review = { id: 'day:2026-11-05', date: '2026-11-05' }

    await save(a.reflections, { ...review, text: 'cedo' })
    vi.setSystemTime(2_000)
    await save(b.reflections, { ...review, text: 'tarde' })
    await syncOnce(a, remote)
    await syncOnce(b, remote)
    await syncOnce(a, remote)

    expect(await a.reflections.toArray()).toEqual([expect.objectContaining({ text: 'tarde' })])
    expect(await b.reflections.toArray()).toEqual([expect.objectContaining({ text: 'tarde' })])
  })

  it('replaces the seeded defaults with edits from another device', async () => {
    const remote = new MemoryRemote()
    const a = newDevice()
    const b = newDevice()
    expect((await b.settings.get(SETTINGS_ID))?.staleAfter).toBe(3)

    await patch(a.settings, SETTINGS_ID, { staleAfter: 5 })
    await syncOnce(a, remote)
    await syncOnce(b, remote)

    expect((await b.settings.get(SETTINGS_ID))?.staleAfter).toBe(5)
  })
})

describe('batches', () => {
  const row = '12345678' // 10 characters as JSON

  it('closes a batch at the row count or the byte budget', () => {
    expect(batches([row, row, row], 2, 1_000)).toEqual([[row, row], [row]])
    expect(batches([row, row, row], 500, 25)).toEqual([[row, row], [row]])
  })

  it('sends a row larger than the budget on its own', () => {
    expect(batches([row, 'x'.repeat(100), row], 500, 25)).toEqual([[row], ['x'.repeat(100)], [row]])
  })
})
