// The schedule of NoneCash's recurring bills, as NoneCash works it out (src/features/bills/logic.ts
// there): the same days here, so a bill shows on the day NoneCash says it's due.
import type { DayKey, MonthKey } from '../../db/types'
import { nthBusinessDay } from '../../lib/businessDays'
import { daysBetween, shiftDay } from '../../lib/dates'
import { dayOfMonth, monthOf } from '../../lib/months'

export type Recurrence = { freq: 'monthly'; interval: number; dayOfMonth: number } | { freq: 'weekly'; interval: number }

export type PaymentMethod = 'pix' | 'debit' | 'credit' | 'cash' | 'boleto'

/** A recurring bill of NoneCash (the fields this app reads). Amounts in cents. */
export interface CashBill {
  id: string
  name: string
  amountCents: number
  categoryId?: string
  method: PaymentMethod
  cardId?: string
  recurrence: Recurrence
  start: DayKey
  end?: DayKey
  count?: number
  businessDay?: number
  estimated?: boolean
  autoDebit?: boolean
}

/** A bill paid for one month: id is `${billId}:${month}`. */
export interface CashBillPayment {
  billId: string
  month: MonthKey
  paidOn: DayKey
  amountCents: number
}

const monthsBetween = (from: MonthKey, to: MonthKey): number => {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm)
}

type Schedule = Pick<CashBill, 'recurrence' | 'start' | 'end' | 'count' | 'businessDay'>

const monthlyDay = (bill: Schedule, month: MonthKey): DayKey =>
  bill.businessDay ? nthBusinessDay(month, bill.businessDay) : dayOfMonth(month, bill.recurrence.freq === 'monthly' ? bill.recurrence.dayOfMonth : 1)

/** The days a bill falls on in a month: none, one, or several for a weekly one. */
export function occurrences(bill: Schedule, month: MonthKey): DayKey[] {
  const interval = Math.max(1, bill.recurrence.interval || 1)
  const inRange = (day: DayKey, index: number) => day >= bill.start && (!bill.end || day <= bill.end) && (!bill.count || index < bill.count)
  if (bill.recurrence.freq === 'monthly') {
    const k = monthsBetween(monthOf(bill.start), month)
    if (k < 0 || k % interval !== 0) return []
    const day = monthlyDay(bill, month)
    const skipped = monthlyDay(bill, monthOf(bill.start)) < bill.start ? 1 : 0
    return inRange(day, k / interval - skipped) ? [day] : []
  }
  const step = 7 * interval
  const first = `${month}-01`
  const offset = Math.max(0, Math.ceil(daysBetween(bill.start, first) / step))
  const days: DayKey[] = []
  for (let i = offset; ; i++) {
    const day = shiftDay(bill.start, i * step)
    if (monthOf(day) > month) break
    if (monthOf(day) === month && inRange(day, i)) days.push(day)
    if (bill.end && day > bill.end) break
  }
  return days
}

export const paymentId = (billId: string, month: MonthKey): string => `${billId}:${month}`
/** The expense a paid bill becomes in NoneCash: the same id on every device, so they converge. */
export const billExpenseId = (billId: string, month: MonthKey): string => `bill:${billId}:${month}`

/** Paid by itself (débito automático, or a charge on the card): NoneCash marks it paid on its day. */
export const paysItself = (bill: Pick<CashBill, 'autoDebit' | 'method'>): boolean => Boolean(bill.autoDebit) || bill.method === 'credit'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const formatMoney = (cents: number): string => brl.format(cents / 100)
