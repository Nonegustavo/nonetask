import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import { dayTime } from '../../lib/dates'
import { aheadLabel, notificationId, reminderChanges, reminderPlan, reminderSignature, type SetReminder } from './plan'

let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`,
  type: 'task',
  text: 'Ligar para o banco',
  log: 'daily',
  date: '2026-12-15',
  time: '14:30',
  status: 'open',
  order: 0,
  migrationCount: 0,
  updatedAt: 1,
  deleted: 0,
  dirty: 0,
  ...fields,
})

const now = dayTime('2026-12-15', '10:00')

describe('reminderPlan', () => {
  it('sets one for each open task or event with a time, still to come', () => {
    const plan = reminderPlan(
      [
        entry({ id: 'a' }),
        entry({ id: 'b', type: 'event', text: 'Dentista', time: '09:00', date: '2026-12-16' }),
        entry({ id: 'past', time: '08:00' }),
        entry({ id: 'done', status: 'done' }),
        entry({ id: 'note', type: 'note' }),
        entry({ id: 'no time', time: undefined }),
        entry({ id: 'gone', deleted: 1 }),
        entry({ id: 'month', log: 'monthly', date: undefined, month: '2026-12' }),
        entry({ id: 'far', date: '2026-12-30' }),
      ],
      [],
      now,
      '2026-12-15',
      0,
    )
    expect(plan.map((r) => [r.key, r.body])).toEqual([
      ['a', '14:30 · tarefa'],
      ['b', '09:00 · evento'],
    ])
    expect(plan[0]).toMatchObject({ title: 'Ligar para o banco', day: '2026-12-15', at: dayTime('2026-12-15', '14:30'), id: notificationId('a') })
  })

  it('rings minutes before when asked', () => {
    const [r] = reminderPlan([entry({ id: 'a' })], [], now, '2026-12-15', 15)
    expect(r.at).toBe(dayTime('2026-12-15', '14:15'))
    expect(r.body).toBe('14:30 · tarefa, daqui a 15 min')
  })

  it('also sets the repeating ones for the days not written yet, with the id their copy will have', () => {
    const source = entry({ id: 's', date: '2026-12-14', time: '07:00', repeat: { every: 'day', from: '2026-12-14' } })
    const plan = reminderPlan([entry({ id: 's~2026-12-16', seriesId: 's', time: '07:00', date: '2026-12-16', deleted: 1 })], [source], now, '2026-12-15', 0)
    // Today's 07:00 already passed, the 16th's copy was deleted: from the 17th to the 22nd.
    expect(plan.map((r) => r.key)).toEqual(['s~2026-12-17', 's~2026-12-18', 's~2026-12-19', 's~2026-12-20', 's~2026-12-21', 's~2026-12-22'])
  })

  it('numbers a bullet the same way every time', () => {
    expect(notificationId('abc')).toBe(notificationId('abc'))
    expect(notificationId('abc')).not.toBe(notificationId('abd'))
    expect(notificationId('abc')).toBeGreaterThan(0)
  })
})

describe('a bullet\'s own warning time', () => {
  it('names the time ahead plainly', () => {
    expect(aheadLabel(10)).toBe('10 min')
    expect(aheadLabel(60)).toBe('1 h')
    expect(aheadLabel(90)).toBe('1 h 30 min')
    expect(aheadLabel(1440)).toBe('1 dia')
  })

  it('goes before the setting from Ajustes, for one bullet and for a series', () => {
    const plan = reminderPlan(
      [entry({ id: 'own', remindBefore: 60 }), entry({ id: 'setting' }), entry({ id: 'on time', remindBefore: 0 })],
      [entry({ id: 'series', date: '2026-12-14', time: '18:00', remindBefore: 30, repeat: { every: 'day', from: '2026-12-14' } })],
      now,
      '2026-12-15',
      10,
    )
    const at = (key: string) => plan.find((r) => r.key === key)
    expect(at('own')).toMatchObject({ at: dayTime('2026-12-15', '13:30'), body: '14:30 · tarefa, daqui a 1 h' })
    expect(at('setting')?.at).toBe(dayTime('2026-12-15', '14:20'))
    expect(at('on time')).toMatchObject({ at: dayTime('2026-12-15', '14:30'), body: '14:30 · tarefa' })
    expect(at('series~2026-12-15')?.at).toBe(dayTime('2026-12-15', '17:30'))
  })
})

describe('reminderChanges', () => {
  const reminder = (id: number, title = 'Dentista'): SetReminder => ({
    id,
    key: `e${id}`,
    at: dayTime('2026-12-15', '14:30'),
    title,
    body: '14:30 · evento',
    day: '2026-12-15',
    channel: 'lembretes',
  })
  const sign = (r: SetReminder) => reminderSignature(r, 'icone', true)
  const said = (...reminders: SetReminder[]) => Object.fromEntries(reminders.map((r) => [String(r.id), sign(r)]))

  it('leaves alone the ones that say the same, sets the new and cancels the gone', () => {
    const [same, fresh, gone] = [reminder(1), reminder(2), reminder(3)]
    expect(reminderChanges([same, fresh], [1, 3], said(same, gone), sign)).toEqual({ cancel: [3], set: [fresh] })
  })

  it('sets again one that says something else now', () => {
    const before = reminder(1)
    const now = reminder(1, 'Dentista, sala 2')
    expect(reminderChanges([now], [1], said(before), sign)).toEqual({ cancel: [1], set: [now] })
  })

  it('sets again as exact the ones set before the phone allowed it', () => {
    const one = reminder(1)
    const before = { '1': reminderSignature(one, 'icone', false) }
    expect(reminderChanges([one], [1], before, sign)).toEqual({ cancel: [1], set: [one] })
  })

  it('sets one again when nothing says how it was set', () => {
    const one = reminder(1)
    expect(reminderChanges([one], [1], {}, sign)).toEqual({ cancel: [1], set: [one] })
  })

  it('sets every one again when asked to, whatever they said', () => {
    const [one, two, gone] = [reminder(1), reminder(2), reminder(3)]
    expect(reminderChanges([one, two], [1, 3], said(one, gone), sign, true)).toEqual({ cancel: [1, 3], set: [one, two] })
  })
})
