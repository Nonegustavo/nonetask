import { describe, expect, it } from 'vitest'
import { keyboardWatch } from './keyboard'

describe('keyboardWatch', () => {
  it('says when the keyboard goes down, once', () => {
    const step = keyboardWatch(400, 800)
    expect(step(400, 480)).toBe(false)
    expect(step(400, 800)).toBe(true)
    expect(step(400, 800)).toBe(false)
  })

  it('follows a keyboard that slides, and one that changes height (the emojis, the suggestions)', () => {
    const step = keyboardWatch(400, 800)
    expect([700, 600, 500, 460, 500, 640].map((height) => step(400, height))).toEqual([false, false, false, false, false, false])
    expect(step(400, 760)).toBe(true)
  })

  it('ignores a small bar that comes and goes', () => {
    const step = keyboardWatch(400, 800)
    expect(step(400, 744)).toBe(false)
    expect(step(400, 800)).toBe(false)
  })

  it('starts over when the phone turns', () => {
    const step = keyboardWatch(400, 800)
    step(400, 480)
    expect(step(800, 400)).toBe(false)
    expect(step(800, 200)).toBe(false)
    expect(step(800, 400)).toBe(true)
  })

  it('learns the whole height when it started with the keyboard up', () => {
    const step = keyboardWatch(400, 480)
    expect(step(400, 800)).toBe(false)
    expect(step(400, 480)).toBe(false)
    expect(step(400, 800)).toBe(true)
  })
})
