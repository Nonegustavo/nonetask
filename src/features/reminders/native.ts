import type { PermissionState } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { liveQuery } from 'dexie'
import { useSyncExternalStore } from 'react'
import { SETTINGS_ID, db } from '../../db/schema'
import type { ReminderSetting } from '../../db/types'
import { vibrationSetting } from '../../lib/vibration'
import { dayKey, shiftDay } from '../../lib/dates'
import { isAndroidApp } from '../../lib/platform'
import { loadHolidays, repeatingSources } from '../journal/store'
import { AHEAD_DAYS, reminderPlan, type Reminder } from './plan'

export const CHANNEL = 'lembretes'
/**
 * The same reminders without vibration. Android fixes a channel's vibration once it exists, so turning
 * it off in Ajustes moves the reminders to this second channel instead.
 */
export const QUIET_CHANNEL = 'lembretes-sem-vibrar'

/** A reminder as set on the phone: the plan's, on the channel that vibrates or the quiet one. */
type SetReminder = Reminder & { channel: string }

/** What the phone allows, for the Ajustes card. */
export interface ReminderStatus {
  /** Notifications at all (asked once, the first time there is a reminder to set). */
  display?: PermissionState
  /** Ringing at the minute (Android 12+ asks for it in its settings); without it Android may delay them. */
  exact?: PermissionState
  /** How many are set now. */
  set: number
  error?: string
}

let status: ReminderStatus = { set: 0 }
const listeners = new Set<() => void>()
function setStatus(changes: Partial<ReminderStatus>) {
  status = { ...status, ...changes }
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useReminderStatus = (): ReminderStatus => useSyncExternalStore(subscribe, () => status)

/** The reminder setting, with its default: on, at the time. */
export const reminderSetting = (stored: ReminderSetting | undefined): ReminderSetting => stored ?? { on: true, before: 0 }

/** Asked once on this phone: a "no" is not asked again (Ajustes has the button). */
const ASKED_KEY = 'nonetask.reminders.asked'
/** What each notification set now says, to set again only the ones that changed. */
const SET_KEY = 'nonetask.reminders.set'

/** The status bar icon (res/drawable), named on each reminder. */
const SMALL_ICON = 'ic_stat_nonetask'
// The icon is part of what a reminder says, so the ones set before it was named on each are set again.
const signature = (r: SetReminder) => `${r.at}|${r.title}|${r.body}|${r.channel}|${SMALL_ICON}`

function readSet(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SET_KEY) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}

async function compute(): Promise<SetReminder[]> {
  const settings = await db.settings.get(SETTINGS_ID)
  const setting = reminderSetting(settings?.reminders)
  if (!setting.on) return []
  const channel = vibrationSetting(settings?.vibration).reminders ? CHANNEL : QUIET_CHANNEL
  const today = dayKey()
  const [entries, sources] = await Promise.all([
    // Deleted rows too: a deleted repeating copy must not come back as a reminder.
    db.entries.where('date').between(today, shiftDay(today, AHEAD_DAYS), true, true).toArray(),
    repeatingSources(),
    // The holidays in the settings, which move some repetitions (and come back here when they change).
    loadHolidays(),
  ])
  return reminderPlan(entries, sources, Date.now(), today, setting.before).map((r) => ({ ...r, channel }))
}

let applying: Promise<void> = Promise.resolve()

/** Makes the phone's set reminders match the plan: cancels the ones gone or changed, sets the new. */
async function apply(plan: SetReminder[]): Promise<void> {
  let { display } = await LocalNotifications.checkPermissions()
  if (display !== 'granted' && plan.length > 0 && !localStorage.getItem(ASKED_KEY)) {
    localStorage.setItem(ASKED_KEY, '1')
    display = (await LocalNotifications.requestPermissions()).display
  }
  const exact = (await LocalNotifications.checkExactNotificationSetting().catch(() => ({ exact_alarm: 'denied' as PermissionState }))).exact_alarm
  setStatus({ display, exact })
  if (display !== 'granted') return

  const before = readSet()
  const wanted = new Map(plan.map((r) => [String(r.id), r]))
  const pending = (await LocalNotifications.getPending()).notifications
  const stale = pending.filter((n) => {
    const r = wanted.get(String(n.id))
    return !r || before[String(n.id)] !== signature(r)
  })
  if (stale.length > 0) await LocalNotifications.cancel({ notifications: stale.map((n) => ({ id: n.id })) })
  const kept = new Set(pending.filter((n) => !stale.includes(n)).map((n) => String(n.id)))
  const fresh = plan.filter((r) => !kept.has(String(r.id)))
  if (fresh.length > 0) {
    await LocalNotifications.schedule({
      notifications: fresh.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        channelId: r.channel,
        // Named on each reminder, as NoneCash does, so the status bar shows the clipboard at its full size
        // even when the app's own setting (capacitor.config.ts) didn't reach the APK.
        smallIcon: SMALL_ICON,
        iconColor: '#e3a452',
        schedule: { at: new Date(r.at), allowWhileIdle: true },
        // Without the phone's "alarms and reminders" permission it is set as near the time as Android
        // allows, and no settings screen pops up in the middle of using the app.
        isExactNotification: exact === 'granted',
        autoCancel: true,
        extra: { day: r.day, key: r.key },
      })),
    })
  }
  localStorage.setItem(SET_KEY, JSON.stringify(Object.fromEntries(plan.map((r) => [String(r.id), signature(r)]))))
  setStatus({ set: plan.length, error: undefined })
}

/** Sets the reminders again now (after a permission changed in Ajustes). */
export function refreshReminders(): void {
  void compute().then(queue)
}

function queue(plan: SetReminder[]) {
  applying = applying
    .then(() => apply(plan))
    .catch((error: unknown) => {
      console.warn('Lembretes', error)
      setStatus({ error: error instanceof Error ? error.message : String(error) })
    })
}

/** Asks for notifications again (the button in Ajustes, after a "no"). */
export async function askNotifications(): Promise<void> {
  const { display } = await LocalNotifications.requestPermissions()
  setStatus({ display })
  refreshReminders()
}

/** Opens Android's screen to let the app ring at the exact minute. */
export async function askExact(): Promise<void> {
  const { exact_alarm } = await LocalNotifications.changeExactNotificationSetting()
  setStatus({ exact: exact_alarm })
  // Set again as exact the ones set before.
  localStorage.removeItem(SET_KEY)
  refreshReminders()
}

/**
 * In the Android app, keeps the phone's reminders in step with the bullets: on every change to the days
 * ahead or to the setting, when the app comes back, and each hour (a reminder for the 8th day ahead).
 * Tapping one opens its day.
 */
export function startReminders(): void {
  if (!isAndroidApp()) return
  void LocalNotifications.createChannel({
    id: CHANNEL,
    name: 'Lembretes',
    description: 'Tarefas e eventos no horário anotado',
    importance: 4,
    visibility: 1,
    vibration: true,
  }).catch(() => undefined)
  void LocalNotifications.createChannel({
    id: QUIET_CHANNEL,
    name: 'Lembretes sem vibrar',
    description: 'Os mesmos lembretes, quando a vibração deles está desligada nos Ajustes do NoneTask',
    importance: 4,
    visibility: 1,
    vibration: false,
  }).catch(() => undefined)
  void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    const day = (notification.extra as { day?: string } | undefined)?.day
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) location.hash = day === dayKey() ? '#/' : `#/?dia=${day}`
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = ''
  const send = (plan: SetReminder[]) => {
    const key = JSON.stringify(plan)
    if (key === last) return
    last = key
    clearTimeout(timer)
    // Typing a line writes it several times: set once it settles.
    timer = setTimeout(() => queue(plan), 800)
  }
  liveQuery(compute).subscribe({ next: send, error: (error: unknown) => console.warn(error) })
  const refresh = () => void compute().then(send)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh()
  })
  setInterval(refresh, 60 * 60_000)
}
