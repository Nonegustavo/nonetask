import { describe, expect, it } from 'vitest'
import type { Entry } from '../../db/types'
import type { Line } from './logic'
import { dropIndex, fullIndex, siblingSpans, stepAside } from './reorder'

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

  it('leaves a line where it was when none of the ones it goes among shows', () => {
    // c was found by the search under p, which is folded: the others under p don't show.
    const all = [line('p', 0), line('a', 1, 'p'), line('b', 1, 'p'), line('c', 1, 'p'), line('d', 1, 'p'), line('q', 0)]
    const shown = [line('p', 0), line('c', 1, 'p'), line('q', 0)]
    expect(fullIndex(all, shown, 'c', 0)).toBe(2)
    // An only child has nowhere to go.
    expect(fullIndex([line('p', 0), line('a', 1, 'p')], [line('p', 0), line('a', 1, 'p')], 'a', 0)).toBe(0)
  })

  it('makes the lines between where a line was and where it would go step aside', () => {
    // Five lines, the one at 2 lifted. `to` is its place among the other four.
    const steps = (to: number) => [0, 1, 3, 4].map((at) => stepAside(at, 2, to))
    // Where it was: nobody moves.
    expect(steps(2)).toEqual([0, 0, 0, 0])
    // To the top: the two above it go down one place.
    expect(steps(0)).toEqual([1, 1, 0, 0])
    expect(steps(1)).toEqual([0, 1, 0, 0])
    // To the bottom: the two below it go up one place.
    expect(steps(3)).toEqual([0, 0, -1, 0])
    expect(steps(4)).toEqual([0, 0, -1, -1])
  })
})
