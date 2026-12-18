import { describe, expect, it } from 'vitest'
import { addPoint, grabs, moveStroke, shapePath, strokePath, touches } from './drawing'

describe('strokePath', () => {
  it('draws a dot, a line and a smoothed curve', () => {
    expect(strokePath([])).toBe('')
    expect(strokePath([5, 5])).toBe('M5 5l0 0')
    expect(strokePath([0, 0, 10, 10])).toBe('M0 0L10 10')
    expect(strokePath([0, 0, 10, 0, 20, 10])).toBe('M0 0Q10 0 15 5L20 10')
  })
})

describe('addPoint', () => {
  it('rounds and skips points too close to the last', () => {
    expect(addPoint([], 1.4, 2.6)).toEqual([1, 3])
    expect(addPoint([1, 3], 2, 3)).toEqual([1, 3])
    expect(addPoint([1, 3], 10, 3)).toEqual([1, 3, 10, 3])
  })
})

describe('touches', () => {
  const stroke = { color: 'ink', width: 4, points: [0, 0, 100, 0] }

  it('hits near the line and misses away from it', () => {
    expect(touches(stroke, 50, 5, 4)).toBe(true)
    expect(touches(stroke, 50, 20, 4)).toBe(false)
    expect(touches({ ...stroke, points: [10, 10] }, 12, 12, 2)).toBe(true)
  })
})

describe('shapes', () => {
  const base = { color: 'ink', width: 4 }
  it('draws a line, a rectangle and an ellipse between two corners', () => {
    expect(shapePath({ ...base, shape: 'line', points: [0, 0, 10, 20] })).toBe('M0 0L10 20')
    expect(shapePath({ ...base, shape: 'rect', points: [10, 10, 30, 40] })).toBe('M10 10H30V40H10Z')
    expect(shapePath({ ...base, shape: 'ellipse', points: [0, 0, 20, 10] })).toBe('M0 5A10 5 0 1 0 20 5A10 5 0 1 0 0 5Z')
    expect(shapePath({ ...base, points: [0, 0, 10, 10] })).toBe('M0 0L10 10')
  })

  it('erases a rectangle by its edge, not by its inside', () => {
    const rect = { ...base, shape: 'rect' as const, points: [100, 100, 300, 300] }
    expect(touches(rect, 300, 200, 4)).toBe(true)
    expect(touches(rect, 200, 200, 4)).toBe(false)
  })

  it('takes hold of a shape from inside it to move it', () => {
    const ellipse = { ...base, shape: 'ellipse' as const, points: [100, 100, 300, 200] }
    expect(grabs(ellipse, 200, 150, 4)).toBe(true)
    expect(grabs(ellipse, 105, 105, 4)).toBe(false)
    expect(grabs({ ...base, points: [0, 0, 100, 0] }, 50, 50, 4)).toBe(false)
  })

  it('moves every point of a stroke', () => {
    expect(moveStroke({ ...base, points: [0, 0, 10, 10] }, 5.4, -2).points).toEqual([5, -2, 15, 8])
  })
})
