import { describe, expect, it } from 'vitest'
import { DEFAULT_HOLIDAYS, easter, holidayOn, holidaySettings, holidaysOf, isWorkday, workdayFrom, type HolidaySettings } from './holidays'

const none: HolidaySettings = { carnaval: false, state: false, cities: [], own: [] }
const dates = (year: number, settings: HolidaySettings) => holidaysOf(year, settings).map((h) => h.date)

describe('holidays', () => {
  it('computes Easter and the days that move with it', () => {
    expect(easter(2026)).toBe('2026-04-05')
    expect(easter(2027)).toBe('2027-03-28')
    const all = holidaysOf(2027, { ...none, carnaval: true, cities: ['gravatai'] })
    expect(all.filter((h) => h.name === 'Carnaval').map((h) => h.date)).toEqual(['2027-02-08', '2027-02-09'])
    expect(all.find((h) => h.name === 'Sexta-feira Santa')?.date).toBe('2027-03-26')
    expect(all.find((h) => h.name === 'Corpus Christi')?.date).toBe('2027-05-27')
  })

  it('has the national ones always, and the others only when on', () => {
    expect(dates(2027, none)).toContain('2027-11-20')
    expect(dates(2027, none)).not.toContain('2027-09-20')
    expect(dates(2027, none)).not.toContain('2027-05-27')
    expect(dates(2027, { ...none, state: true })).toContain('2027-09-20')
    expect(dates(2027, { ...none, cities: ['gravatai'] })).toEqual(expect.arrayContaining(['2027-08-02', '2027-05-27']))
    expect(dates(2027, { ...none, cities: ['porto-alegre'] })).toEqual(expect.arrayContaining(['2027-02-02', '2027-05-27']))
    expect(dates(2027, { ...none, cities: ['porto-alegre'] })).not.toContain('2027-08-02')
  })

  it("adds one's own, every year or once", () => {
    const own = { ...none, own: [{ date: '03-10', name: 'Folga' }, { date: '2027-06-11', name: 'Ponte' }] }
    expect(dates(2027, own)).toEqual(expect.arrayContaining(['2027-03-10', '2027-06-11']))
    expect(dates(2028, own)).toContain('2028-03-10')
    expect(dates(2028, own)).not.toContain('2028-06-11')
  })

  it('tells workdays and finds the next or previous one', () => {
    expect(isWorkday('2026-12-25', none)).toBe(false) // Natal, sexta
    expect(isWorkday('2026-12-26', none)).toBe(false) // sábado
    expect(isWorkday('2026-12-28', none)).toBe(true)
    expect(isWorkday('2027-02-08', DEFAULT_HOLIDAYS)).toBe(false) // Carnaval
    expect(workdayFrom('2026-12-25', 1, none)).toBe('2026-12-28')
    expect(workdayFrom('2026-12-27', -1, none)).toBe('2026-12-24')
    // Carnaval after a weekend: back to Friday, on to Wednesday.
    expect(workdayFrom('2027-02-08', -1, DEFAULT_HOLIDAYS)).toBe('2027-02-05')
    expect(workdayFrom('2027-02-06', 1, DEFAULT_HOLIDAYS)).toBe('2027-02-10')
    expect(holidayOn('2027-09-20', DEFAULT_HOLIDAYS)?.name).toBe('Revolução Farroupilha')
  })

  it('fills in what older settings lack', () => {
    expect(holidaySettings(undefined)).toEqual(DEFAULT_HOLIDAYS)
    expect(holidaySettings({ carnaval: false })).toEqual({ ...DEFAULT_HOLIDAYS, carnaval: false })
  })
})
