import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import { pointingTo } from './Backlinks'

const entry = (id: string, fields: Partial<Entry>): Entry => ({
  id,
  text: id,
  type: 'note',
  log: 'daily',
  status: 'open',
  order: 0,
  migrationCount: 0,
  updatedAt: 0,
  deleted: 0,
  dirty: 0,
  ...fields,
})

describe('backlinks', () => {
  it('lists the bullets elsewhere that have the collection attached, newest first', () => {
    const rows = [
      entry('old', { date: '2026-12-01', attach: [{ kind: 'collection', id: 'c' }] }),
      entry('new', { date: '2026-12-10', attach: [{ kind: 'collection', id: 'c' }] }),
      entry('other', { date: '2026-12-11', attach: [{ kind: 'collection', id: 'd' }] }),
      entry('gone', { date: '2026-12-12', deleted: 1, attach: [{ kind: 'collection', id: 'c' }] }),
      entry('inside', { log: 'collection', collection: 'c', attach: [{ kind: 'collection', id: 'c' }] }),
    ]
    expect(pointingTo(rows, 'c').map((e) => e.id)).toEqual(['new', 'old'])
  })
})
