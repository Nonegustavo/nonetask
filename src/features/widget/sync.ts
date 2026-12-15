import { registerPlugin } from '@capacitor/core'
import { liveQuery } from 'dexie'
import { db } from '../../db/schema'
import { dayKey, shiftDay } from '../../lib/dates'
import { isAndroidApp } from '../../lib/platform'
import { loadHolidays, repeatingSources } from '../journal/store'
import { AHEAD_DAYS, widgetData, type WidgetData } from './summary'

/** The native side lives in android/app/src/main/java/.../WidgetPlugin.kt (app from native level 2). */
interface WidgetPlugin {
  update(data: WidgetData): Promise<void>
}

const Widget = registerPlugin<WidgetPlugin>('Widget')

async function compute(): Promise<WidgetData> {
  const today = dayKey()
  const [entries, sources] = await Promise.all([
    // Deleted rows too: a deleted repeating copy must not come back on the widget.
    db.entries.where('date').between(today, shiftDay(today, AHEAD_DAYS), true, true).toArray(),
    repeatingSources(),
    // The holidays in the settings, which move some repetitions (and come back here when they change).
    loadHolidays(),
  ])
  return widgetData(entries, sources, today)
}

/**
 * Keeps the home-screen widget current in the Android app: on every change to the days ahead, and when
 * the app comes back (a new day may have started). An app installed before the widget has no Widget
 * plugin: the call fails quietly there.
 */
export function startWidgetSync(): void {
  if (!isAndroidApp()) return
  let last = ''
  const send = (data: WidgetData) => {
    const key = JSON.stringify(data)
    if (key === last) return
    last = key
    Widget.update(data).catch(() => {
      last = ''
    })
  }
  liveQuery(compute).subscribe({ next: send, error: (error: unknown) => console.warn('Widget', error) })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void compute().then(send)
  })
}
