// The phone's calendar events (Google Agenda and any other calendar on the phone), as lines on a day's page.
import type { DayKey } from '../../db/types'
import { fold } from '../../lib/fold'
import type { FitAgendaItem, LinkedItem } from '../linked/items'

/** An event of a calendar on the phone, as android/.../CalendarPlugin.kt reads it. */
export interface DeviceEvent {
  /** `${eventId}:${begin}`: one per occurrence. */
  id: string
  title: string
  /** The day it starts. */
  day: DayKey
  allDay: boolean
  /** "08:30", for one that isn't all day. */
  time?: string
  endDay?: DayKey
  end?: string
  location?: string
}

/** Words that tell, in an event's title, the kind of workout it is (NoneFit's `kind`). */
const WORKOUT_WORDS: Record<string, string[]> = {
  run: ['corrida', 'correr', 'run', 'longao', 'intervalado', 'rodagem', 'prova', 'regenerativo'],
  gym: ['academia', 'musculacao', 'treino', 'ficha', 'gym'],
  walk: ['caminhada', 'caminhar'],
}

const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** How far apart, in minutes, an event and a workout may start and still be the same thing. */
const SAME_WORKOUT_GAP = 120

/**
 * Whether an event is a workout that NoneFit already puts on the day (the routine that writes NoneFit's
 * workouts to the calendar, or one written there by hand): a word of the workout's kind in its title,
 * and a start near the workout's (or no time on one of them).
 */
export function isWorkoutOf(event: DeviceEvent, workout: FitAgendaItem): boolean {
  const title = fold(event.title)
  const words = WORKOUT_WORDS[workout.kind] ?? [fold(workout.title).split(/\s+/)[0] ?? '']
  if (!words.some((word) => word && new RegExp(`\\b${word}\\b`).test(title))) return false
  if (!event.time || !workout.time) return true
  return Math.abs(minutes(event.time) - minutes(workout.time)) <= SAME_WORKOUT_GAP
}

/**
 * The events of a day as lines of their own: all-day ones first (no time), then by time. An event that
 * is one of NoneFit's workouts that day is left out (NoneFit's line already shows it), and so is the
 * same event twice (same title and time, from two calendars or two series).
 */
export function calendarItems(events: DeviceEvent[], day: DayKey, workouts: FitAgendaItem[] = []): LinkedItem[] {
  const seen = new Set<string>()
  const items: LinkedItem[] = []
  for (const event of events) {
    if (event.day !== day) continue
    if (workouts.some((workout) => isWorkoutOf(event, workout))) continue
    const same = `${fold(event.title)}|${event.time ?? ''}`
    if (seen.has(same)) continue
    seen.add(same)
    items.push({
      key: `calendar:${event.id}`,
      source: 'calendar',
      type: 'event',
      text: event.title,
      time: event.allDay ? undefined : event.time,
      detail: event.location || undefined,
      state: 'open',
    })
  }
  return items
}
