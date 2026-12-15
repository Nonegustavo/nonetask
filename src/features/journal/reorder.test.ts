import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import type { Line } from './logic'
import { dropIndex, fullIndex, siblingSpans } from './reorder'

const line = (id: string, depth: number, parentId?: string): Line => ({ entry: { id, parentId } as Entry, depth })

describe('reorder', () => {
  it('drops before the first sibling whose middle is below the finger', () => {
    const others = [
      { id: 'a', top: 0, bottom: 20 },
      { id: 'b', top: 20, bottom: 40 },
    ]
    expect(dropIndex(others, 5)).toBe(0)
    expect(dropIndex(others, 15)).toBe(1)
    expect(dropIndex(others, 35)).toBe(2)
  })

  it('finds the siblings and where each one’s own lines end', () => {
    const lines = [line('a', 0), line('a1', 1, 'a'), line('a2', 1, 'a'), line('b', 0), line('c', 0), line('c1', 1, 'c')]
    expect(siblingSpans(lines, 'b')).toEqual([
      { id: 'a', last: 'a2' },
      { id: 'b', last: 'b' },
      { id: 'c', last: 'c1' },
    ])
    expect(siblingSpans(lines, 'a2')).toEqual([
      { id: 'a1', last: 'a1' },
      { id: 'a2', last: 'a2' },
    ])
  })

  it('turns a place among the lines showing into a place among all of them', () => {
    // b and d are done and hidden; a, c and e show.
    const all = [line('a', 0), line('b', 0), line('c', 0), line('d', 0), line('e', 0)]
    const shown = [line('a', 0), line('c', 0), line('e', 0)]
    // e dropped above c (place 1 among a, c): before c, place 2 among a, b, c, d.
    expect(fullIndex(all, shown, 'e', 1)).toBe(2)
    // a dropped at the end (after e): place 4, after e, among b, c, d, e.
    expect(fullIndex(all, shown, 'a', 2)).toBe(4)
    // Nothing hidden: the place stays.
    expect(fullIndex(all, all, 'a', 3)).toBe(3)
  })
})
