import { describe, expect, it } from 'vitest'
import { billExpenseId, formatMoney, occurrences, paymentId, paysItself, type CashBill } from './bills'

const bill = (over: Partial<CashBill>): CashBill => ({
  id: 'b',
  name: 'Aluguel',
  amountCents: 150000,
  method: 'pix',
  recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 10 },
  start: '2026-01-10',
  ...over,
})

describe('occurrences', () => {
  it('falls on its day each month from the start', () => {
    expect(occurrences(bill({}), '2026-12')).toEqual(['2026-12-10'])
    expect(occurrences(bill({}), '2025-12')).toEqual([])
    expect(occurrences(bill({ recurrence: { freq: 'monthly', interval: 1, dayOfMonth: 31 } }), '2027-02')).toEqual(['2027-02-28'])
  })
  it('respects the interval, the end and the count', () => {
    const quarterly = bill({ recurrence: { freq: 'monthly', interval: 3, dayOfMonth: 10 } })
    expect(occurrences(quarterly, '2026-04')).toEqual(['2026-04-10'])
    expect(occurrences(quarterly, '2026-05')).toEqual([])
    expect(occurrences(bill({ end: '2026-06-30' }), '2026-07')).toEqual([])
    expect(occurrences(bill({ count: 3 }), '2026-03')).toEqual(['2026-03-10'])
    expect(occurrences(bill({ count: 3 }), '2026-04')).toEqual([])
    // Started after the day: the first month has none, and the count starts the month after.
    expect(occurrences(bill({ start: '2026-01-20', count: 2 }), '2026-01')).toEqual([])
    expect(occurrences(bill({ start: '2026-01-20', count: 2 }), '2026-03')).toEqual(['2026-03-10'])
    expect(occurrences(bill({ start: '2026-01-20', count: 2 }), '2026-04')).toEqual([])
  })
  it('can fall on a business day', () => {
    expect(occurrences(bill({ businessDay: 5 }), '2027-01')).toEqual(['2027-01-08'])
  })
  it('repeats weekly', () => {
    const weekly = bill({ recurrence: { freq: 'weekly', interval: 1 }, start: '2026-12-01' })
    expect(occurrences(weekly, '2026-12')).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'])
    expect(occurrences(weekly, '2027-01')[0]).toBe('2027-01-05')
    expect(occurrences(bill({ recurrence: { freq: 'weekly', interval: 2 }, start: '2026-12-01' }), '2026-12')).toHaveLength(3)
  })
})

describe('bills as NoneCash keeps them', () => {
  it('names the payment and the expense as NoneCash does', () => {
    expect(paymentId('b', '2026-12')).toBe('b:2026-12')
    expect(billExpenseId('b', '2026-12')).toBe('bill:b:2026-12')
  })
  it('knows which bills pay themselves', () => {
    expect(paysItself({ method: 'credit' })).toBe(true)
    expect(paysItself({ method: 'pix', autoDebit: true })).toBe(true)
    expect(paysItself({ method: 'boleto' })).toBe(false)
  })
  it('writes reais', () => {
    expect(formatMoney(150000).replace(/\s/g, ' ')).toBe('R$ 1.500,00')
  })
})
