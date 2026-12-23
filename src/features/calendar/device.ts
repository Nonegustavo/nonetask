// The phone's calendars, through android/.../CalendarPlugin.kt: read only. The plugin also rings each
// event's own reminders itself, from Android's alarms, even with the app closed.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { liveQuery } from 'dexie'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { SETTINGS_ID, db } from '../../db/schema'
import type { DayKey } from '../../db/types'
import { vibrationSetting } from '../../lib/vibration'
import { isAndroidApp } from '../../lib/platform'
import type { DeviceEvent } from './events'

/** The feature's state on this phone. */
export interface CalendarConfig {
  on: boolean
  /** Its reminders ring without vibrating (the reminders' vibration off in Ajustes). */
  quiet: boolean
  /** "granted", "denied", "prompt"… */
  permission: string
  /** Whether calendars were chosen in Ajustes (otherwise the visible ones, without holidays and birthdays). */
  chosen: boolean
}

export interface PhoneCalendar {
  id: string
  name: string
  account: string
  /** "#RRGGBB" */
  color: string
  included: boolean
}

interface DeviceCalendarPlugin {
  settings(): Promise<CalendarConfig>
  configure(options: { on?: boolean; quiet?: boolean; calendars?: string[] | null }): Promise<CalendarConfig>
  calendars(): Promise<{ calendars: PhoneCalendar[] }>
  events(options: { from: number; to: number }): Promise<{ events: DeviceEvent[] }>
  addListener(event: 'changed', listener: () => void): Promise<PluginListenerHandle>
}

const DeviceCalendar = registerPlugin<DeviceCalendarPlugin>('DeviceCalendar')

/** Only the Android app has it, from the APK that brought the plugin. */
export const hasDeviceCalendar = (): boolean => isAndroidApp() && Capacitor.isPluginAvailable('DeviceCalendar')

interface Store {
  config?: CalendarConfig
  /** The calendar didn't answer: no config is coming. */
  out?: boolean
  /** Goes up when the calendar or the setting changes, for the days on screen to read again. */
  version: number
}

let store: Store = { version: 0 }
const listeners = new Set<() => void>()
function setStore(changes: Partial<Store>) {
  store = { ...store, ...changes }
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const bump = () => setStore({ version: store.version + 1 })

export const useCalendarStore = (): Store => useSyncExternalStore(subscribe, () => store)

async function loadConfig(): Promise<void> {
  try {
    setStore({ config: await DeviceCalendar.settings() })
  } catch (error) {
    console.warn('Agenda', error)
    setStore({ out: true })
  }
}

/** Turns the calendar on or off, or changes its calendars; turning on asks for the permission first. */
export async function configureCalendar(options: { on?: boolean; calendars?: string[] | null }): Promise<CalendarConfig> {
  const quiet = await quietNow()
  const config = await DeviceCalendar.configure({ ...options, quiet })
  setStore({ config })
  bump()
  return config
}

export const phoneCalendars = async (): Promise<PhoneCalendar[]> => (await DeviceCalendar.calendars()).calendars

async function quietNow(): Promise<boolean> {
  const settings = await db.settings.get(SETTINGS_ID)
  return !vibrationSetting(settings?.vibration).reminders
}

/**
 * In the Android app: keeps the days on screen in step with the calendar (when it changes, when the app
 * comes back) and the vibration of its reminders in step with Ajustes > Vibração.
 */
export function startDeviceCalendar(): void {
  if (!hasDeviceCalendar()) return
  void loadConfig()
  void DeviceCalendar.addListener('changed', bump).catch(() => undefined)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    void loadConfig()
    bump()
  })
  liveQuery(quietNow).subscribe({
    next: (quiet) => {
      if (store.config?.on && store.config.quiet !== quiet) {
        void DeviceCalendar.configure({ quiet })
          .then((config) => setStore({ config }))
          .catch(() => undefined)
      }
    },
    error: (error: unknown) => console.warn(error),
  })
}

const DAY_MS = 24 * 60 * 60_000

const NONE: DeviceEvent[] = []

/** The events of a day on the phone's calendars; none when the calendar is off or out of reach; undefined while reading. */
export function useDeviceEvents(day: DayKey): DeviceEvent[] | undefined {
  const { config, out, version } = useCalendarStore()
  const asking = hasDeviceCalendar() && !config && !out
  const on = hasDeviceCalendar() && config?.on === true && config.permission === 'granted'
  const [found, setFound] = useState<{ day: DayKey; events: DeviceEvent[] }>()
  useEffect(() => {
    if (!on) return
    let current = true
    const [y, m, d] = day.split('-').map(Number)
    const midnight = new Date(y, m - 1, d).getTime()
    // A day around it, for an all-day event (kept in UTC by Android) and one that starts the night before.
    DeviceCalendar.events({ from: midnight - DAY_MS, to: midnight + 2 * DAY_MS })
      .then(({ events }) => {
        if (current) setFound({ day, events: events.filter((event) => event.day === day) })
      })
      .catch((error: unknown) => {
        console.warn('Agenda', error)
        if (current) setFound((now) => (now?.day === day ? now : { day, events: [] }))
      })
    return () => {
      current = false
    }
  }, [on, day, version])
  if (!on) return asking ? undefined : NONE
  return found?.day === day ? found.events : undefined
}
