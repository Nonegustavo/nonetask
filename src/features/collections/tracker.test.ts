import { describe, expect, it } from 'vitest'
import { addHabit, monthCount, moveHabit, removeHabit, renameHabit, ticked, toggleTick } from './tracker'

describe('tracker', () => {
  it('flips a day on and off', () => {
    let ticks = toggleTick(undefined, 'h', '2026-12-17')
    ticks = toggleTick(ticks, 'h', '2026-12-02')
    expect(ticks).toEqual({ h: ['2026-12-02', '2026-12-17'] })
    expect(ticked(ticks, 'h', '2026-12-17')).toBe(true)
    expect(monthCount(ticks, 'h', '2026-12')).toBe(2)
    expect(monthCount(ticks, 'h', '2027-01')).toBe(0)
    ticks = toggleTick(toggleTick(ticks, 'h', '2026-12-17'), 'h', '2026-12-02')
    expect(ticks).toEqual({})
  })

  it('adds, renames, moves and removes habits (with their marks)', () => {
    let habits = addHabit(addHabit(undefined, ' Ler '), 'Água')
    expect(habits.map((h) => h.name)).toEqual(['Ler', 'Água'])
    habits = renameHabit(habits, habits[1].id, 'Beber água')
    habits = moveHabit(habits, habits[1].id, -1)
    expect(habits.map((h) => h.name)).toEqual(['Beber água', 'Ler'])
    expect(moveHabit(habits, habits[0].id, -1)).toEqual(habits)
    const after = removeHabit({ habits, ticks: { [habits[0].id]: ['2026-12-01'], [habits[1].id]: ['2026-12-02'] } }, habits[0].id)
    expect(after.habits?.map((h) => h.name)).toEqual(['Ler'])
    expect(Object.keys(after.ticks ?? {})).toEqual([habits[1].id])
  })
})
