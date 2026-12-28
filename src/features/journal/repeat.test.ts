import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import { daysAhead, fallsOn, instanceId, occurrences, repeatCopy, repeatLabel } from './repeat'

const source = (fields: Partial<Entry> = {}): Entry => ({
  id: 's1',
  type: 'task',
  text: 'Regar as plantas',
  log: 'daily',
  date: '2026-12-14', // segunda
  status: 'open',
  order: 0,
  migrationCount: 0,
  updatedAt: 1,
  deleted: 0,
  dirty: 0,
  repeat: { every: 'day', from: '2026-12-14' },
  ...fields,
})

describe('fallsOn', () => {
  it('repeats every day after its own day, never before', () => {
    const s = source()
    expect(fallsOn(s, '2026-12-14')).toBe(false)
    expect(fallsOn(s, '2026-12-13')).toBe(false)
    expect(fallsOn(s, '2026-12-15')).toBe(true)
  })

  it('starts on the day the repetition was set', () => {
    const s = source({ repeat: { every: 'day', from: '2026-12-20' } })
    expect(fallsOn(s, '2026-12-19')).toBe(false)
    expect(fallsOn(s, '2026-12-20')).toBe(true)
  })

  it('skips weekends and national holidays on business days', () => {
    const s = source({ repeat: { every: 'weekdays', from: '2026-12-14' } })
    expect(fallsOn(s, '2026-12-18')).toBe(true) // sexta
    expect(fallsOn(s, '2026-12-19')).toBe(false) // sábado
    expect(fallsOn(s, '2026-12-25')).toBe(false) // Natal
  })

  it('repeats on the chosen weekdays, or on its own weekday', () => {
    expect(fallsOn(source({ repeat: { every: 'week', from: '2026-12-14' } }), '2026-12-21')).toBe(true)
    expect(fallsOn(source({ repeat: { every: 'week', from: '2026-12-14' } }), '2026-12-16')).toBe(false)
    const s = source({ repeat: { every: 'week', days: [3, 5], from: '2026-12-14' } })
    expect(fallsOn(s, '2026-12-16')).toBe(true)
    expect(fallsOn(s, '2026-12-18')).toBe(true)
    expect(fallsOn(s, '2026-12-21')).toBe(false)
  })

  it('repeats monthly on its day, or on the last day of a shorter month', () => {
    const s = source({ date: '2027-01-31', repeat: { every: 'month', from: '2027-01-31' } })
    expect(fallsOn(s, '2027-02-28')).toBe(true)
    expect(fallsOn(s, '2027-03-31')).toBe(true)
    expect(fallsOn(s, '2027-03-30')).toBe(false)
  })
})

describe('copies', () => {
  it('copies what the source says now, open, with an id that is the same everywhere', () => {
    const copy = repeatCopy(source({ status: 'done', time: '07:30', priority: true, migrationCount: 2 }), '2026-12-15', 3)
    expect(copy).toEqual({
      id: 's1~2026-12-15',
      type: 'task',
      text: 'Regar as plantas',
      priority: true,
      time: '07:30',
      log: 'daily',
      date: '2026-12-15',
      status: 'open',
      order: 3,
      migrationCount: 0,
      seriesId: 's1',
    })
  })

  it('lists the days still without a copy', () => {
    const written = new Set([instanceId('s1', '2026-12-15')])
    const days = ['2026-12-14', '2026-12-15', '2026-12-16']
    expect(occurrences([source()], days, written).map((o) => o.day)).toEqual(['2026-12-16'])
    expect(occurrences([source({ deleted: 1 })], days, new Set())).toEqual([])
  })
})

describe('daysAhead', () => {
  it('has the repeating bullets on every day ahead, once, without the deleted ones', () => {
    const copy = (day: string, fields: Partial<Entry> = {}): Entry => ({ ...source({ id: instanceId('s1', day), date: day, seriesId: 's1' }), repeat: undefined, ...fields })
    const rows = [copy('2026-12-16', { status: 'done' }), copy('2026-12-17', { deleted: 1 })]
    const ahead = daysAhead(rows, [source()], '2026-12-15', '2026-12-19')
    expect(ahead.map((e) => [e.date, e.status])).toEqual([
      ['2026-12-16', 'done'],
      ['2026-12-18', 'open'],
      ['2026-12-19', 'open'],
    ])
  })

  it('reaches the last month and keeps the choice of staying off the calendar', () => {
    const monthly = source({ offCalendar: true, repeat: { every: 'month', from: '2026-12-14' } })
    const ahead = daysAhead([], [monthly], '2026-12-15', '2027-12-31')
    expect(ahead).toHaveLength(12)
    expect(ahead.at(-1)?.date).toBe('2027-12-14')
    expect(ahead.every((e) => e.offCalendar)).toBe(true)
  })
})

describe('repeatLabel', () => {
  it('says how it repeats', () => {
    expect(repeatLabel({ every: 'day', from: '' }, '2026-12-14')).toBe('Todo dia')
    expect(repeatLabel({ every: 'weekdays', from: '' }, '2026-12-14')).toBe('Dias úteis')
    expect(repeatLabel({ every: 'week', from: '' }, '2026-12-14')).toBe('Toda segunda')
    expect(repeatLabel({ every: 'week', days: [6], from: '' }, '2026-12-14')).toBe('Todo sábado')
    expect(repeatLabel({ every: 'week', days: [5, 1, 3], from: '' }, '2026-12-14')).toBe('Toda segunda, quarta e sexta')
    expect(repeatLabel({ every: 'month', from: '' }, '2026-12-14')).toBe('Todo mês, no dia 14')
  })
})

describe('more repetition rules', () => {
  const none = { carnaval: false, state: false, cities: [], own: [] }

  it('repeats every year on its day and month, 29 February on the 28th', () => {
    const s = source({ date: '2026-12-15', repeat: { every: 'year', from: '2026-12-15' } })
    expect(fallsOn(s, '2027-12-15', none)).toBe(true)
    expect(fallsOn(s, '2027-11-15', none)).toBe(false)
    const leap = source({ date: '2028-02-29', repeat: { every: 'year', from: '2028-02-29' } })
    expect(fallsOn(leap, '2029-02-28', none)).toBe(true)
    expect(fallsOn(leap, '2032-02-29', none)).toBe(true)
    expect(fallsOn(leap, '2032-02-28', none)).toBe(false)
    expect(repeatLabel(s.repeat!, '2026-12-15')).toBe('Todo ano, em 15 de dezembro')
  })

  it('moves a day off to the next workday, or back to the one before', () => {
    // Day 25 of each month: 25/12/2026 is Christmas (Friday), so Monday 28 or Thursday 24.
    const next = source({ date: '2026-11-25', repeat: { every: 'month', from: '2026-11-25', shift: 'next' } })
    expect(fallsOn(next, '2026-12-25', none)).toBe(false)
    expect(fallsOn(next, '2026-12-28', none)).toBe(true)
    expect(fallsOn(next, '2026-12-24', none)).toBe(false)
    const back = source({ date: '2026-11-25', repeat: { every: 'month', from: '2026-11-25', shift: 'previous' } })
    expect(fallsOn(back, '2026-12-24', none)).toBe(true)
    expect(fallsOn(back, '2026-12-28', none)).toBe(false)
    // A day that is a workday stays where it is.
    expect(fallsOn(next, '2027-01-25', none)).toBe(true)
    expect(repeatLabel(next.repeat!, '2026-11-25')).toBe('Todo mês, no dia 25; num dia não útil, no próximo dia útil')
  })

  it('goes by the holidays in the settings', () => {
    const s = source({ date: '2027-01-02', repeat: { every: 'month', from: '2027-01-02', shift: 'next' } })
    // 2 August 2027 is a Monday: a holiday only in Gravataí.
    expect(fallsOn(s, '2027-08-02', none)).toBe(true)
    expect(fallsOn(s, '2027-08-02', { ...none, cities: ['gravatai'] })).toBe(false)
    expect(fallsOn(s, '2027-08-03', { ...none, cities: ['gravatai'] })).toBe(true)
    const workdays = source({ repeat: { every: 'weekdays', from: '2026-12-14' } })
    expect(fallsOn(workdays, '2027-09-20', none)).toBe(true)
    expect(fallsOn(workdays, '2027-09-20', { ...none, state: true })).toBe(false)
  })

  it('stops after the last day', () => {
    const s = source({ repeat: { every: 'day', from: '2026-12-14', until: '2026-12-20' } })
    expect(fallsOn(s, '2026-12-20', none)).toBe(true)
    expect(fallsOn(s, '2026-12-21', none)).toBe(false)
    expect(repeatLabel(s.repeat!, '2026-12-14')).toBe('Todo dia, até 20/12/2026')
  })

  it('keeps a series going when only its first bullet was deleted', () => {
    const gone = source({ deleted: 1 })
    const alone = source({ deleted: 1, repeat: { every: 'day', from: '2026-12-14', keepsGoing: true } })
    expect(occurrences([gone], ['2026-12-15'], new Set(), none)).toEqual([])
    expect(occurrences([alone], ['2026-12-15'], new Set(), none)).toHaveLength(1)
  })

  it('repeats notes too', () => {
    const note = source({ type: 'note', text: 'Beber água' })
    expect(repeatCopy(note, '2026-12-15', 0)).toMatchObject({ type: 'note', seriesId: 's1' })
  })
})
