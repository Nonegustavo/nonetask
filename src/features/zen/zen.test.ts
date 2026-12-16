import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import type { LinkedItem } from '../linked/items'
import { pageLines } from '../journal/logic'
import { isDoubleTap, zenLines, zenLinked } from './zen'

let seq = 0
const entry = (fields: Partial<Entry> = {}): Entry => ({
  id: `e${++seq}`,
  type: 'task',
  text: 'Regar as plantas',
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

const texts = (lines: { entry: Entry; depth: number }[]) => lines.map(({ entry, depth }) => `${depth}:${entry.text}`)

describe('zenLines', () => {
  it('keeps only the tasks to do and the ones done on the day', () => {
    const page = [
      entry({ text: 'a' }),
      entry({ text: 'b', status: 'done' }),
      entry({ text: 'c', type: 'note' }),
      entry({ text: 'd', type: 'event' }),
      entry({ text: 'e', status: 'migrated' }),
      entry({ text: 'f', status: 'scheduled' }),
      entry({ text: 'g', status: 'cancelled' }),
    ]
    expect(texts(zenLines(pageLines(page), false))).toEqual(['0:a', '0:b'])
  })

  it('leaves the done ones out when done ones are hidden', () => {
    const page = [entry({ text: 'a' }), entry({ text: 'b', status: 'done' })]
    expect(texts(zenLines(pageLines(page), true))).toEqual(['0:a'])
  })

  it('keeps a subtask under its task, and moves it out from under a note', () => {
    const task = entry({ text: 'mudança' })
    const sub = entry({ text: 'caixas', parentId: task.id })
    const note = entry({ text: 'ideias', type: 'note' })
    const under = entry({ text: 'ligar', parentId: note.id })
    const deeper = entry({ text: 'anotar o número', parentId: under.id })
    expect(texts(zenLines(pageLines([task, sub, note, under, deeper]), false))).toEqual([
      '0:mudança',
      '1:caixas',
      '0:ligar',
      '1:anotar o número',
    ])
  })
})

describe('zenLinked', () => {
  const item = (state: LinkedItem['state']): LinkedItem => ({ key: state, source: 'habit', type: 'task', text: state, state })
  it('keeps what is open, late or done, and drops the done ones when they are hidden', () => {
    const all = (['open', 'done', 'skipped', 'missed', 'late'] as const).map(item)
    expect(zenLinked(all, false).map((i) => i.state)).toEqual(['open', 'done', 'late'])
    expect(zenLinked(all, true).map((i) => i.state)).toEqual(['open', 'late'])
  })
})

describe('isDoubleTap', () => {
  it('needs two taps close in time and place', () => {
    const first = { x: 100, y: 200, at: 1000 }
    expect(isDoubleTap(undefined, first)).toBe(false)
    expect(isDoubleTap(first, { x: 110, y: 205, at: 1250 })).toBe(true)
    expect(isDoubleTap(first, { x: 110, y: 205, at: 1500 })).toBe(false)
    expect(isDoubleTap(first, { x: 200, y: 200, at: 1200 })).toBe(false)
  })
})
