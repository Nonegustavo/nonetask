import { describe, expect, it } from 'vitest'
import { hiddenWithDone, linkedItems, mirrorOf, type MirrorRow } from './items'

let n = 0
const row = (app: MirrorRow['app'], collection: string, id: string, data: Record<string, unknown>, deleted: 0 | 1 = 0): MirrorRow => ({
  key: `${app}/${collection}/${id}`,
  app,
  collection,
  id,
  data,
  updatedAt: ++n,
  deleted,
})

const water = row('fit', 'habits', 'h1', { name: 'Beber água', kind: 'count', unit: 'copos', target: 8, polarity: 'good', startDate: '2026-12-01', order: 1 })
const read = row('fit', 'habits', 'h2', { name: 'Ler', kind: 'check', polarity: 'good', startDate: '2026-12-01', order: 0, time: '21:30' })
const smoke = row('fit', 'habits', 'h3', { name: 'Fumar', kind: 'check', polarity: 'bad', startDate: '2026-12-01', order: 2 })
const gym = row('fit', 'habits', 'h4', { name: 'Academia', kind: 'check', polarity: 'good', startDate: '2026-12-01', order: 3, frequency: { times: 2, per: 'week' } })
const rent = row('cash', 'bills', 'b1', { name: 'Aluguel', amountCents: 150000, method: 'pix', recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 10 }, start: '2026-01-10' })
const phone = row('cash', 'bills', 'b2', { name: 'Celular', amountCents: 5000, method: 'credit', cardId: 'c', recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 10 }, start: '2026-01-10' })
const agenda = row('fit', 'taskAgenda', '2026-12-10', {
  date: '2026-12-10',
  items: [
    { key: 'a', kind: 'run', title: 'Corrida leve 5 km', status: 'done', time: '06:30' },
    { key: 'b', kind: 'gym', title: 'Ficha A', status: 'planned' },
  ],
})

describe('what the other apps put on a day', () => {
  it('lists workouts, habits and bills, by time', () => {
    const items = linkedItems('2026-12-10', '2026-12-13', mirrorOf([water, read, smoke, rent, phone, agenda]))
    expect(items.map((i) => i.text)).toEqual(['Corrida leve 5 km', 'Ler', 'Ficha A', 'Beber água', 'Aluguel', 'Celular'])
    expect(items[0]).toMatchObject({ type: 'event', state: 'done', time: '06:30' })
    expect(items.find((i) => i.text === 'Beber água')).toMatchObject({ type: 'task', detail: '0/8 copos', action: { kind: 'habit', habitId: 'h1' } })
    // A day gone by and not paid: late. One on the card pays itself and isn't checked here.
    expect(items.find((i) => i.text === 'Aluguel')).toMatchObject({ state: 'late', action: { kind: 'bill', billId: 'b1', month: '2026-12' } })
    expect(items.find((i) => i.text === 'Celular')?.action).toBeUndefined()
  })

  it('reads the state from the apps', () => {
    const logs = [
      row('fit', 'habitLogs', 'h1:2026-12-13', { habitId: 'h1', date: '2026-12-13', value: 8 }),
      row('fit', 'habitLogs', 'h2:2026-12-13', { habitId: 'h2', date: '2026-12-13', value: 0, skipped: 1 }),
      row('cash', 'billPayments', 'b1:2026-12', { billId: 'b1', month: '2026-12', paidOn: '2026-12-09', amountCents: 149000 }),
    ]
    const day = linkedItems('2026-12-13', '2026-12-13', mirrorOf([water, read, ...logs]))
    expect(day.find((i) => i.text === 'Beber água')).toMatchObject({ state: 'done', detail: '8/8 copos' })
    expect(day.find((i) => i.text === 'Ler')?.state).toBe('skipped')
    const due = linkedItems('2026-12-10', '2026-12-13', mirrorOf([rent, ...logs]))
    expect(due[0].state).toBe('done')
    expect(due[0].detail?.replace(/\s/g, ' ')).toBe('R$ 1.490,00')
  })

  it('leaves out habits to avoid, archived ones, deleted rows and days before a habit began', () => {
    const archived = row('fit', 'habits', 'h5', { name: 'Velho', kind: 'check', polarity: 'good', startDate: '2026-01-01', archived: 1 })
    const gone = row('fit', 'habits', 'h6', { name: 'Apagado', kind: 'check', polarity: 'good', startDate: '2026-01-01' }, 1)
    expect(linkedItems('2026-11-30', '2026-12-13', mirrorOf([water, smoke, archived, gone]))).toEqual([])
  })

  it('shows a weekly habit until its week is met, and on the days it was done', () => {
    // Week of Sunday 2026-12-13: done Monday and Tuesday, twice a week.
    const logs = ['2026-12-14', '2026-12-15'].map((d) => row('fit', 'habitLogs', `h4:${d}`, { habitId: 'h4', date: d, value: 1 }))
    const mirror = mirrorOf([gym, ...logs])
    expect(linkedItems('2026-12-14', '2026-12-16', mirror)).toHaveLength(1)
    expect(linkedItems('2026-12-16', '2026-12-16', mirror)).toHaveLength(0)
    expect(linkedItems('2026-12-13', '2026-12-16', mirror)).toHaveLength(0)
    expect(linkedItems('2026-12-13', '2026-12-16', mirrorOf([gym, logs[0]]))[0]).toMatchObject({ detail: '2×/semana', state: 'open' })
  })

  it("doesn't check off a habit on a day still ahead", () => {
    expect(linkedItems('2026-12-14', '2026-12-13', mirrorOf([read]))[0].action).toBeUndefined()
  })
})

describe('hiddenWithDone', () => {
  it('hides done lines and skipped habits, and keeps open, late and missed ones', () => {
    expect(hiddenWithDone('done')).toBe(true)
    expect(hiddenWithDone('skipped')).toBe(true)
    expect(hiddenWithDone('open')).toBe(false)
    expect(hiddenWithDone('late')).toBe(false)
    expect(hiddenWithDone('missed')).toBe(false)
  })
})
