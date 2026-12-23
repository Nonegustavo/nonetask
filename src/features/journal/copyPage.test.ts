import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import { bulletsText, pageText } from './copyPage'

let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`,
  type: 'task',
  text: 'Tarefa',
  log: 'daily',
  date: '2026-12-16',
  status: 'open',
  order: seq,
  migrationCount: 0,
  updatedAt: 1,
  deleted: 0,
  dirty: 0,
  ...fields,
})

describe('pageText', () => {
  it('writes the title, each bullet with its signs and indent, and the reflection', () => {
    const parent = entry({ text: 'Viagem', priority: true })
    const child = entry({ type: 'note', text: 'levar casaco', parentId: parent.id })
    const event = entry({ type: 'event', text: 'Dentista', time: '14:00' })
    const done = entry({ text: 'Mercado', status: 'done' })
    const dropped = entry({ text: 'Banco', status: 'cancelled' })
    const linked = entry({ text: 'Ler', attach: [{ kind: 'link', url: 'https://example.com' }, { kind: 'day', date: '2026-12-20' }] })
    expect(pageText('Quarta', [parent, child, event, done, dropped, linked], 'Bom dia')).toBe(
      ['Quarta', '', '* • Viagem', '  – levar casaco', '◦ 14:00 Dentista', '× Mercado', '• ~~Banco~~', '• Ler [https://example.com] [dia 20/12/2026]', '', 'Reflexão: Bom dia', ''].join('\n'),
    )
  })

  it('leaves off what is done when the page hides it', () => {
    const open = entry({ text: 'Ligar' })
    const done = entry({ text: 'Mercado', status: 'done' })
    expect(pageText('Quarta', [open, done], undefined, new Map(), new Map(), true)).toBe(['Quarta', '', '• Ligar', ''].join('\n'))
  })

  it('copies one bullet with every bullet under it, from the left', () => {
    const before = entry({ text: 'Antes' })
    const trip = entry({ text: 'Viagem' })
    const bag = entry({ type: 'note', text: 'mala', parentId: trip.id })
    const coat = entry({ text: 'casaco', parentId: bag.id, status: 'done' })
    const after = entry({ text: 'Depois' })
    expect(bulletsText(new Set([trip.id]), [before, trip, bag, coat, after])).toBe(['• Viagem', '  – mala', '    × casaco', ''].join('\n'))
  })

  it('copies several in the page order, each with what is under it, none twice', () => {
    const trip = entry({ text: 'Viagem' })
    const bag = entry({ type: 'note', text: 'mala', parentId: trip.id })
    const between = entry({ text: 'Fica' })
    const list = entry({ text: 'Compras' })
    const milk = entry({ text: 'leite', parentId: list.id })
    const all = [trip, bag, between, list, milk]
    expect(bulletsText(new Set([list.id, bag.id, trip.id]), all)).toBe(['• Viagem', '  – mala', '• Compras', '  • leite', ''].join('\n'))
    expect(bulletsText(new Set([milk.id, bag.id]), all)).toBe(['– mala', '• leite', ''].join('\n'))
    expect(bulletsText(new Set(), all)).toBe('')
  })
})
