import type { Collection, DayKey, Habit } from '../../db/types'
import { newId } from '../../lib/ids'

/** A tracker's marks with one day flipped for one habit (on if it was off, off if it was on). */
export function toggleTick(ticks: Collection['ticks'], habit: string, day: DayKey): Record<string, DayKey[]> {
  const all = { ...ticks }
  const days = all[habit] ?? []
  all[habit] = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort()
  if (all[habit].length === 0) delete all[habit]
  return all
}

/** Whether a habit was done on a day. */
export const ticked = (ticks: Collection['ticks'], habit: string, day: DayKey): boolean => !!ticks?.[habit]?.includes(day)

/** How many days of the month (AAAA-MM) the habit was done. */
export const monthCount = (ticks: Collection['ticks'], habit: string, month: string): number =>
  (ticks?.[habit] ?? []).filter((day) => day.startsWith(`${month}-`)).length

export const addHabit = (habits: Habit[] | undefined, name: string): Habit[] => [...(habits ?? []), { id: newId(), name: name.trim() }]

export const renameHabit = (habits: Habit[] | undefined, id: string, name: string): Habit[] =>
  (habits ?? []).map((habit) => (habit.id === id ? { ...habit, name: name.trim() } : habit))

/** Takes a habit away, with its marks. */
export function removeHabit(collection: Pick<Collection, 'habits' | 'ticks'>, id: string): Pick<Collection, 'habits' | 'ticks'> {
  const ticks = { ...collection.ticks }
  delete ticks[id]
  return { habits: (collection.habits ?? []).filter((habit) => habit.id !== id), ticks }
}

/** Moves a habit's column one place left (-1) or right (1). */
export function moveHabit(habits: Habit[] | undefined, id: string, by: -1 | 1): Habit[] {
  const list = [...(habits ?? [])]
  const from = list.findIndex((habit) => habit.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= list.length) return list
  ;[list[from], list[to]] = [list[to], list[from]]
  return list
}
