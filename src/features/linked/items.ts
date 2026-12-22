// What the other apps bring to a day of the journal, worked out from the rows this device keeps of them
// (see mirror.ts): NoneFit's workouts (events) and habits (tasks), and NoneCash's bills (tasks).
import type { DayKey } from '../../db/types'
import { shiftDay, weekStart } from '../../lib/dates'
import { monthOf } from '../../lib/months'
import { calendarItems, type DeviceEvent } from '../calendar/events'
import { formatMoney, occurrences, paymentId, paysItself, type CashBill, type CashBillPayment } from './bills'

/** Which app a row comes from: NoneFit (`records`) or NoneCash (`cash_records`). */
export type LinkedApp = 'fit' | 'cash'

/** A row of another app, as this device keeps it. */
export interface MirrorRow {
  /** `${app}/${collection}/${id}` */
  key: string
  app: LinkedApp
  collection: string
  id: string
  data: Record<string, unknown>
  updatedAt: number
  deleted: 0 | 1
}

export const mirrorKey = (app: LinkedApp, collection: string, id: string): string => `${app}/${collection}/${id}`

/** A habit of NoneFit (the fields read here). */
export interface FitHabit {
  id: string
  name: string
  kind: 'check' | 'count'
  unit?: string
  polarity: 'good' | 'bad'
  target?: number
  startDate: DayKey
  archived?: 0 | 1
  order?: number
  time?: string
  reminder?: { time: string }
  frequency?: { times: number; per: 'week' }
}

export interface FitHabitLog {
  habitId: string
  date: DayKey
  value: number
  skipped?: 0 | 1
}

/** One workout of a day, as NoneFit publishes its calendar for this app (collection `taskAgenda`). */
export interface FitAgendaItem {
  key: string
  kind: string
  title: string
  /** planned, done, missed or active (a gym workout in progress). */
  status: 'planned' | 'done' | 'missed' | 'active'
  /** "07:00" */
  time?: string
}

export type LinkedState = 'open' | 'done' | 'skipped' | 'missed' | 'late'

/** Whether a line goes away when done bullets are hidden: a done one, and a habit skipped (struck through). */
export const hiddenWithDone = (state: LinkedState): boolean => state === 'done' || state === 'skipped'

/** A line the other apps put on a day's page. */
export interface LinkedItem {
  key: string
  /** NoneFit's workouts and habits, NoneCash's bills, the phone's calendar events. */
  source: 'workout' | 'habit' | 'bill' | 'calendar'
  type: 'task' | 'event'
  text: string
  /** A few words after the text: the amount, "3/8 copos", "2×/semana". */
  detail?: string
  time?: string
  state: LinkedState
  /** Checking it off here checks it off in its app; unset when it can't be (a workout, a bill that pays itself, a day ahead). */
  action?: { kind: 'habit'; habitId: string; date: DayKey } | { kind: 'bill'; billId: string; month: string }
}

/** The rows of the mirror, by collection: the live ones only. */
export interface Mirror {
  habits: FitHabit[]
  habitLogs: FitHabitLog[]
  agenda: Map<DayKey, FitAgendaItem[]>
  bills: CashBill[]
  payments: Map<string, CashBillPayment>
}

export function mirrorOf(rows: MirrorRow[]): Mirror {
  const mirror: Mirror = { habits: [], habitLogs: [], agenda: new Map(), bills: [], payments: new Map() }
  for (const row of rows) {
    if (row.deleted) continue
    const data = { ...row.data, id: row.id }
    if (row.app === 'fit' && row.collection === 'habits') mirror.habits.push(data as unknown as FitHabit)
    else if (row.app === 'fit' && row.collection === 'habitLogs') mirror.habitLogs.push(data as unknown as FitHabitLog)
    else if (row.app === 'fit' && row.collection === 'taskAgenda') {
      const items = (row.data.items as FitAgendaItem[] | undefined) ?? []
      mirror.agenda.set(row.id, Array.isArray(items) ? items : [])
    } else if (row.app === 'cash' && row.collection === 'bills') mirror.bills.push(data as unknown as CashBill)
    else if (row.app === 'cash' && row.collection === 'billPayments') mirror.payments.set(row.id, data as unknown as CashBillPayment)
  }
  return mirror
}

/** A habit's weekly target, 1 to 6 days (as NoneFit reads it); undefined for a daily one. */
const weeklyTimes = (habit: Pick<FitHabit, 'frequency'>): number | undefined => {
  const times = habit.frequency?.per === 'week' ? Math.round(habit.frequency.times) : undefined
  return times !== undefined && times >= 1 && times <= 6 ? times : undefined
}

/** What doing a habit on a day takes: 1 for a check, the goal for a count. */
export const habitGoal = (habit: Pick<FitHabit, 'kind' | 'target'>): number => (habit.kind === 'count' ? Math.max(1, habit.target ?? 1) : 1)

const isMet = (habit: FitHabit, value = 0) => value >= habitGoal(habit)

/**
 * The habits to do on a day, as tasks: the good ones that exist by then and aren't archived. A weekly
 * one ("3× por semana") shows while its week isn't met yet, and on the days it was done.
 */
function habitItems(day: DayKey, today: DayKey, mirror: Mirror): LinkedItem[] {
  const logs = new Map(mirror.habitLogs.map((log) => [`${log.habitId}:${log.date}`, log]))
  const from = weekStart(day)
  const items: LinkedItem[] = []
  const habits = [...mirror.habits].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  for (const habit of habits) {
    if (habit.polarity !== 'good' || habit.archived === 1) continue
    const log = logs.get(`${habit.id}:${day}`)
    if (day < habit.startDate && !log) continue
    const value = log?.value ?? 0
    const weekly = weeklyTimes(habit)
    if (weekly !== undefined && !isMet(habit, value)) {
      let count = 0
      for (let d = from; d < shiftDay(from, 7); d = shiftDay(d, 1)) {
        if (d !== day && isMet(habit, logs.get(`${habit.id}:${d}`)?.value)) count++
      }
      if (count >= weekly) continue
    }
    const skipped = log?.skipped === 1
    const done = isMet(habit, value)
    const details = [
      habit.kind === 'count' && `${value}/${habitGoal(habit)}${habit.unit ? ` ${habit.unit}` : ''}`,
      weekly !== undefined && `${weekly}×/semana`,
    ].filter(Boolean)
    items.push({
      key: `habit:${habit.id}`,
      source: 'habit',
      type: 'task',
      text: habit.name,
      detail: details.join(' · ') || undefined,
      time: habit.time ?? habit.reminder?.time,
      state: skipped && !done ? 'skipped' : done ? 'done' : 'open',
      // A habit is logged for a day that came; tomorrow's waits for tomorrow, as in NoneFit.
      ...(day <= today && { action: { kind: 'habit' as const, habitId: habit.id, date: day } }),
    })
  }
  return items
}

/** The bills due on a day, as tasks: done once NoneCash has the month paid. */
function billItems(day: DayKey, today: DayKey, mirror: Mirror): LinkedItem[] {
  const month = monthOf(day)
  const items: LinkedItem[] = []
  for (const bill of mirror.bills) {
    if (!occurrences(bill, month).includes(day)) continue
    const payment = mirror.payments.get(paymentId(bill.id, month))
    const automatic = paysItself(bill)
    items.push({
      key: `bill:${bill.id}:${day}`,
      source: 'bill',
      type: 'task',
      text: bill.name,
      detail: [formatMoney(payment?.amountCents ?? bill.amountCents), !payment && bill.estimated && 'estimado', automatic && 'paga sozinha']
        .filter(Boolean)
        .join(' · '),
      state: payment ? 'done' : day < today ? 'late' : 'open',
      // A bill that pays itself is marked paid by NoneCash on its day, with the card's invoice it goes on.
      ...(!automatic && { action: { kind: 'bill' as const, billId: bill.id, month } }),
    })
  }
  return items.sort((a, b) => a.text.localeCompare(b.text, 'pt-BR'))
}

/** The day's workouts, as NoneFit's calendar has them: events, crossed when done. */
function workoutItems(day: DayKey, mirror: Mirror): LinkedItem[] {
  return (mirror.agenda.get(day) ?? []).map((item) => ({
    key: `workout:${item.key}`,
    source: 'workout' as const,
    type: 'event' as const,
    text: item.title,
    time: item.time,
    state: item.status === 'done' ? 'done' : item.status === 'missed' ? 'missed' : 'open',
  }))
}

const SOURCE_ORDER = { calendar: 0, workout: 1, habit: 2, bill: 3 }

/**
 * Everything the other apps put on a day: by time, and those without one after, calendar events,
 * workouts, habits, bills. The phone's calendar events come in `events` (none outside the Android app).
 */
export function linkedItems(day: DayKey, today: DayKey, mirror: Mirror, events: DeviceEvent[] = []): LinkedItem[] {
  const items = [
    ...calendarItems(events, day, mirror.agenda.get(day) ?? []),
    ...workoutItems(day, mirror),
    ...habitItems(day, today, mirror),
    ...billItems(day, today, mirror),
  ]
  const at = (item: LinkedItem) => item.time ?? '99:99'
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => at(a.item).localeCompare(at(b.item)) || SOURCE_ORDER[a.item.source] - SOURCE_ORDER[b.item.source] || a.index - b.index)
    .map(({ item }) => item)
}
