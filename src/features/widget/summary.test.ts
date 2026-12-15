import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import { widgetData, type WidgetLine } from './summary'

let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: `w${++seq}`,
  type: 'task',
  text: 'Tarefa',
  log: 'daily',
  date: '2026-12-15',
  status: 'open',
  order: 0,
  migrationCount: 0,
  updatedAt: 1,
  deleted: 0,
  dirty: 0,
  ...fields,
})
const pages = (days: string) => JSON.parse(days) as Record<string, WidgetLine[]>

describe('widgetData', () => {
  it('sends the pages from today on, in the page order, with signs and closed lines', () => {
    const parent = entry({ text: 'Mercado', order: 0 })
    const child = entry({ text: 'Pão', parentId: parent.id, order: 0, status: 'done' })
    const event = entry({ type: 'event', text: 'Dentista', time: '14:30', order: 1 })
    const yesterday = entry({ date: '2026-12-14', text: 'Ontem' })
    const deleted = entry({ text: 'Apagada', deleted: 1 })
    const data = widgetData([event, child, parent, yesterday, deleted], [], '2026-12-15')
    const days = pages(data.days)
    expect(data.date).toBe('2026-12-15')
    expect(Object.keys(days)).toHaveLength(7)
    expect(days['2026-12-14']).toBeUndefined()
    expect(days['2026-12-15']).toEqual([
      { sign: '•', time: '', text: 'Mercado', closed: false, cancelled: false, depth: 0 },
      { sign: '×', time: '', text: 'Pão', closed: true, cancelled: false, depth: 1 },
      { sign: '◦', time: '14:30', text: 'Dentista', closed: false, cancelled: false, depth: 0 },
    ])
  })

  it('shows a repeating bullet on the days ahead whose copy is not written yet', () => {
    const source = entry({ date: '2026-12-14', text: 'Regar', repeat: { every: 'day', from: '2026-12-14' } })
    const copy = entry({ id: `${source.id}~2026-12-15`, date: '2026-12-15', text: 'Regar', status: 'done', seriesId: source.id })
    const days = pages(widgetData([source, copy], [source], '2026-12-15').days)
    expect(days['2026-12-15']).toEqual([{ sign: '×', time: '', text: 'Regar', closed: true, cancelled: false, depth: 0 }])
    expect(days['2026-12-16']).toEqual([{ sign: '•', time: '', text: 'Regar', closed: false, cancelled: false, depth: 0 }])
  })
})
