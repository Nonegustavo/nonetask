import { describe, expect, it } from 'vitest'
import type { Entry, Reflection } from '../../db/types'
import { fold, hitLink, search } from './search'

let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`,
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
const reflection = (fields: Partial<Reflection>): Reflection => ({ id: 'r', text: '', updatedAt: 1, deleted: 0, dirty: 0, ...fields })

describe('search', () => {
  it('ignores accents and case, and wants every word', () => {
    expect(fold('Reunião ÀS 9')).toBe('reuniao as 9')
    const a = entry({ text: 'Reunião com a Ana' })
    const b = entry({ text: 'Reunião do condomínio' })
    expect(search([a, b], [], 'reuniao', 'all').map((h) => h.kind === 'entry' && h.entry.text)).toEqual(['Reunião com a Ana', 'Reunião do condomínio'])
    expect(search([a, b], [], 'ana reuniao', 'all')).toHaveLength(1)
    expect(search([a, b], [], '  ', 'all')).toEqual([])
  })

  it('puts the newest pages first, a month after its days, and finds reflections', () => {
    const hits = search(
      [entry({ text: 'banco', date: '2026-11-02' }), entry({ text: 'banco', log: 'monthly', date: undefined, month: '2026-12' }), entry({ text: 'banco', date: '2026-12-20' })],
      [reflection({ id: 'day:2026-12-01', date: '2026-12-01', text: 'Fui ao banco' })],
      'banco',
      'all',
    )
    expect(hits.map((h) => h.when)).toEqual(['2026-12', '2026-12-20', '2026-12-01', '2026-11-02'])
  })

  it('keeps only open tasks with "Abertas", and skips deleted ones', () => {
    const hits = search(
      [entry({ text: 'pão' }), entry({ text: 'pão', status: 'done' }), entry({ text: 'pão', type: 'note' }), entry({ text: 'pão', deleted: 1 })],
      [reflection({ date: '2026-12-01', text: 'pão' })],
      'pao',
      'open',
    )
    expect(hits).toHaveLength(1)
  })

  it('leads to the page of the hit', () => {
    const [day] = search([entry({ text: 'x', date: '2026-12-10' })], [], 'x', 'all')
    expect(hitLink(day, '2026-12-15')).toBe('/?dia=2026-12-10')
    expect(hitLink(day, '2026-12-10')).toBe('/')
    const [month] = search([entry({ text: 'x', log: 'monthly', date: undefined, month: '2027-01' })], [], 'x', 'all')
    expect(hitLink(month, '2026-12-15')).toBe('/futuro?mes=2027-01')
    const [future] = search([entry({ text: 'x', log: 'future', date: undefined, month: '2027-05' })], [], 'x', 'all')
    expect(hitLink(future, '2026-12-15')).toBe('/futuro')
  })
})

describe('search by tag', () => {
  const entry = (id: string, text: string): Entry => ({
    id,
    text,
    type: 'task',
    log: 'daily',
    date: '2026-12-17',
    status: 'open',
    order: 0,
    migrationCount: 0,
    updatedAt: 0,
    deleted: 0,
    dirty: 0,
  })

  it('finds the lines tagged, not the words that only contain it', () => {
    const rows = [entry('a', 'ler #Livro hoje'), entry('b', 'livraria'), entry('c', '#livros da estante')]
    expect(search(rows, [], '#livro', 'all').map((hit) => (hit.kind === 'entry' ? hit.entry.id : ''))).toEqual(['a'])
    expect(search(rows, [], '#livro hoje', 'all')).toHaveLength(1)
    expect(search(rows, [], 'livr', 'all')).toHaveLength(3)
  })
})
