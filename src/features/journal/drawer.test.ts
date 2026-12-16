import { describe, expect, it } from 'vitest'
import { drawerTarget } from './drawer'

describe('drawerTarget', () => {
  it('goes to the nearer end when let go slowly', () => {
    expect(drawerTarget(0.3, 0)).toBe(0)
    expect(drawerTarget(0.6, 0.1)).toBe(1)
  })
  it('follows a flick', () => {
    expect(drawerTarget(0.1, 0.8)).toBe(1)
    expect(drawerTarget(0.9, -0.8)).toBe(0)
  })
})
