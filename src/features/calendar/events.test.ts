import { describe, expect, it } from 'vitest'
import type { FitAgendaItem } from '../linked/items'
import { calendarItems, isWorkoutOf, type DeviceEvent } from './events'

const event = (changes: Partial<DeviceEvent>): DeviceEvent => ({
  id: 'e1:1',
  title: 'Reunião',
  day: '2026-12-17',
  allDay: false,
  time: '10:00',
  ...changes,
})

const run: FitAgendaItem = { key: 'r', kind: 'run', title: 'Corrida contínua 6 km', status: 'planned', time: '08:00' }
const gym: FitAgendaItem = { key: 'g', kind: 'gym', title: 'Ficha B', status: 'done', time: '12:46' }

describe('isWorkoutOf', () => {
  it('matches a run written on the calendar with another title, at a near time', () => {
    expect(isWorkoutOf(event({ title: 'Corrida: contínuo 6 km', time: '08:00' }), run)).toBe(true)
    expect(isWorkoutOf(event({ title: 'Academia', time: '12:30' }), gym)).toBe(true)
  })

  it('leaves events of another kind or far from the workout', () => {
    expect(isWorkoutOf(event({ title: 'Psicóloga', time: '08:00' }), run)).toBe(false)
    expect(isWorkoutOf(event({ title: 'Corrida com amigos', time: '18:30' }), run)).toBe(false)
    expect(isWorkoutOf(event({ title: 'Academia', time: '12:30' }), run)).toBe(false)
  })

  it('matches by kind alone when one has no time', () => {
    expect(isWorkoutOf(event({ title: 'Longão', time: undefined, allDay: true }), run)).toBe(true)
  })
})

describe('calendarItems', () => {
  it('lists the day’s events as event lines, without the workouts and repeated events', () => {
    const events = [
      event({ id: 'a:1', title: 'Corrida: contínuo 6 km', time: '08:00' }),
      event({ id: 'b:1', title: 'Trabalho (manhã)', time: '08:30' }),
      event({ id: 'c:1', title: 'Trabalho (manhã)', time: '08:30' }),
      event({ id: 'd:1', title: 'Psicóloga', time: '18:00', location: 'Consultório' }),
      event({ id: 'e:1', title: 'Férias', allDay: true, time: undefined }),
      event({ id: 'f:1', title: 'Amanhã', day: '2026-12-18' }),
    ]
    const items = calendarItems(events, '2026-12-17', [run])
    expect(items.map((i) => i.text)).toEqual(['Trabalho (manhã)', 'Psicóloga', 'Férias'])
    expect(items[1]).toMatchObject({ source: 'calendar', type: 'event', time: '18:00', detail: 'Consultório', state: 'open' })
    expect(items[2].time).toBeUndefined()
  })
})
