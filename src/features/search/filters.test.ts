import { describe, expect, it } from 'vitest'
import type { Entry, Reflection } from '../../db/types'
import { NO_FILTERS, periodDays, periodLabel, readFilters, searchAddress, sieve, toggleFilter, toggleSign, type Filters } from './filters'

const today = '2026-12-28'
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: 'e',
  type: 'task',
  text: 'Ligar para o banco',
  log: 'daily',
  date: '2026-12-13',
  status: 'open',
  order: 0,
  migrationCount: 0,
  updatedAt: 1,
  deleted: 0,
  dirty: 0,
  ...fields,
})
const reflection = (fields: Partial<Reflection> = {}): Reflection => ({ id: 'day:2026-12-01', date: '2026-12-01', text: 'Fui ao banco', updatedAt: 1, deleted: 0, dirty: 0, ...fields })
const passes = (filters: Partial<Filters>, row: Partial<Entry> = {}) => sieve({ ...NO_FILTERS, ...filters }, today).entry(entry(row))

describe('sieve', () => {
  it('keeps the tasks to do with "Abertas", without the days gone by of one that repeats', () => {
    expect(passes({ on: ['abertas'] })).toBe(true)
    expect(passes({ on: ['abertas'] }, { status: 'done' })).toBe(false)
    expect(passes({ on: ['abertas'] }, { type: 'event' })).toBe(false)
    expect(passes({ on: ['abertas'] }, { type: 'note' })).toBe(false)
    expect(passes({ on: ['abertas'] }, { seriesId: 's' })).toBe(false)
    expect(passes({ on: ['abertas'] }, { seriesId: 's', date: today })).toBe(true)
  })

  it('keeps the tasks and events done with "Concluídas"', () => {
    expect(passes({ on: ['concluidas'] }, { status: 'done' })).toBe(true)
    expect(passes({ on: ['concluidas'] }, { type: 'event', status: 'done' })).toBe(true)
    expect(passes({ on: ['concluidas'] }, { status: 'cancelled' })).toBe(false)
  })

  it('adds up two filters of a family and cuts one family by the other', () => {
    expect(passes({ on: ['eventos', 'notas'] }, { type: 'note' })).toBe(true)
    expect(passes({ on: ['eventos', 'notas'] }, { type: 'event' })).toBe(true)
    expect(passes({ on: ['eventos', 'notas'] })).toBe(false)
    expect(passes({ on: ['abertas'], signs: ['*'] })).toBe(false)
    expect(passes({ on: ['abertas'], signs: ['*'] }, { priority: true })).toBe(true)
    expect(passes({ signs: ['*', '?'] }, { marks: ['?'] })).toBe(true)
  })

  it('keeps a period by the day, and by the months it touches for their lists; a collection has no time', () => {
    const period = { from: '2026-12-10', to: '2026-12-20' }
    expect(passes({ period })).toBe(true)
    expect(passes({ period }, { date: '2026-12-21' })).toBe(false)
    expect(passes({ period }, { log: 'monthly', date: undefined, month: '2026-12' })).toBe(true)
    expect(passes({ period }, { log: 'monthly', date: undefined, month: '2026-11' })).toBe(false)
    expect(passes({ period }, { log: 'collection', date: undefined, collection: 'c' })).toBe(false)
  })

  it('keeps reflections only when nothing asked is about a bullet', () => {
    const of = (filters: Partial<Filters>) => sieve({ ...NO_FILTERS, ...filters }, today).reflection(reflection())
    expect(of({})).toBe(true)
    expect(of({ on: ['reflexoes'] })).toBe(true)
    expect(of({ period: 'este-mes' })).toBe(true)
    expect(of({ on: ['notas'] })).toBe(false)
    expect(of({ on: ['abertas'] })).toBe(false)
    expect(of({ signs: ['!'] })).toBe(false)
    expect(of({ period: 'mes-passado' })).toBe(false)
  })
})

describe('toggleFilter', () => {
  it('lets go of the ones that could never be true together', () => {
    const notes = toggleFilter(toggleFilter(NO_FILTERS, 'abertas'), 'notas')
    expect(notes.on).toEqual(['notas'])
    expect(toggleFilter(notes, 'eventos').on).toEqual(['notas', 'eventos'])
    expect(toggleFilter(toggleFilter(notes, 'eventos'), 'concluidas').on).toEqual(['eventos', 'concluidas'])
    expect(toggleFilter(toggleSign(NO_FILTERS, '*'), 'reflexoes')).toEqual({ on: ['reflexoes'], signs: [] })
    expect(toggleSign(toggleFilter(NO_FILTERS, 'reflexoes'), '*')).toEqual({ on: [], signs: ['*'] })
    expect(toggleFilter(notes, 'notas').on).toEqual([])
  })
})

describe('periods', () => {
  it('has the first and the last day of each, and a short name', () => {
    expect(periodDays('este-mes', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(periodDays('mes-passado', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(periodDays('este-ano', today)).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(periodDays('ano-passado', today)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
    expect(periodDays({ from: '2026-12-20', to: '2026-12-10' }, today)).toEqual({ from: '2026-12-10', to: '2026-12-20' })
    expect(periodLabel('mes-passado', today)).toBe('Mês passado')
    expect(periodLabel({ from: '2026-12-10', to: '2026-12-20' }, today)).toBe('10/12 a 20/12')
    expect(periodLabel({ from: '2025-12-10', to: '2026-01-05' }, today)).toBe('10/12/25 a 05/01/26')
    expect(periodLabel({ from: '2026-12-10', to: '2026-12-10' }, today)).toBe('10/12')
  })
})

describe('the address', () => {
  it('keeps the words and the filters, and gives them back', () => {
    const filters: Filters = { on: ['abertas'], signs: ['*', '&'], period: { from: '2026-12-10', to: '2026-12-20' } }
    const address = searchAddress('#casa pão', filters)
    const params = new URLSearchParams(address.split('?')[1])
    expect(params.get('q')).toBe('#casa pão')
    expect(readFilters(params)).toEqual(filters)
    expect(readFilters(new URLSearchParams('periodo=este-ano&filtro=nada'))).toEqual({ on: [], signs: [], period: 'este-ano' })
    expect(readFilters(new URLSearchParams('periodo=constructor'))).toEqual(NO_FILTERS)
    expect(searchAddress(' ', NO_FILTERS)).toBe('/busca')
  })
})
