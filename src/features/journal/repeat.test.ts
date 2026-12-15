import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import { fallsOn, instanceId, occurrences, repeatCopy, repeatLabel } from './repeat'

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
