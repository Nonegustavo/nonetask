import { liveQuery } from 'dexie'
import { dayKey } from '../../lib/dates'
import { SETTINGS_ID, db } from '../../db/schema'
import { setVibrationSetting } from '../../lib/haptics'
import { ensureRepeats, loadHolidays } from './store'

/**
 * Writes today's copies of the repeating bullets as soon as the app opens and when the day turns, so the
 * reminders, the widget and the other devices have them even before the day's page is opened.
 */
export function startDaily(): void {
  // The holidays in the settings, kept current for everything that moves a repetition off a day off.
  liveQuery(() => loadHolidays()).subscribe({ error: (error: unknown) => console.warn('Feriados', error) })
  // The vibration chosen in Ajustes, for the taps that happen outside a screen's render.
  liveQuery(async () => (await db.settings.get(SETTINGS_ID))?.vibration).subscribe({
    next: setVibrationSetting,
    error: (error: unknown) => console.warn('Vibração', error),
  })
  let last = ''
  const check = () => {
    const today = dayKey()
    if (today === last) return
    last = today
    void ensureRepeats(today).catch((error: unknown) => console.warn('Repetições', error))
  }
  check()
  setInterval(check, 60_000)
  document.addEventListener('visibilitychange', check)
}
