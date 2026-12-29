import { describe, expect, it } from 'vitest'
import { typedDate } from './typedDate'

const today = '2026-12-28'

describe('typedDate', () => {
  it('reads a day in the ways people write it', () => {
    for (const text of ['15/12/2026', '15/12/26', '15-12-2026', '15.12.26', '2026-12-15', '15 de dezembro de 2026', '15 dez 2026', '15 Dezembro 2026'])
      expect(typedDate(text, today)).toEqual({ date: '2026-12-15' })
    expect(typedDate('1º de março de 2026', today)).toEqual({ date: '2026-03-01' })
  })

  it('takes, without a year, the nearest to today', () => {
    expect(typedDate('15/12', today)).toEqual({ date: '2026-12-15' })
    expect(typedDate('4/1', today)).toEqual({ date: '2027-01-04' })
    expect(typedDate('15 de março', today)).toEqual({ date: '2027-03-15' })
    expect(typedDate('29/2', today)).toEqual({ date: '2028-02-29' })
    expect(typedDate('março', today)).toEqual({ month: '2027-03' })
    expect(typedDate('novembro', today)).toEqual({ month: '2026-11' })
    // Six months away on both sides: the one that passed.
    expect(typedDate('junho', today)).toEqual({ month: '2026-06' })
  })

  it('reads the days near today and the months with their year', () => {
    expect(typedDate('Hoje', today)).toEqual({ date: '2026-12-28' })
    expect(typedDate('ontem', today)).toEqual({ date: '2026-12-27' })
    expect(typedDate('amanhã', today)).toEqual({ date: '2026-12-29' })
    for (const text of ['março de 2026', 'mar 2026', 'mar/26', '03/2026', '3/2026', '2026-03']) expect(typedDate(text, today)).toEqual({ month: '2026-03' })
  })

  it('leaves alone what is no date, and the words that only start like a month', () => {
    for (const text of ['31/2', '32/12', '13/2026', '15/13', 'mar', 'sete', 'nove', 'marcar', '14:30', '9.5', 'casa 2026', '', 'constructor']) expect(typedDate(text, today)).toBeUndefined()
    expect(typedDate('novem', today)).toEqual({ month: '2026-11' })
  })

  it('takes a year out of any journal for a slip, not a date', () => {
    for (const text of ['15/12/0206', '15/12/0026', '12/0206', '0800-12-05', '0206-12', '15 de dezembro de 0206', 'março de 0026']) expect(typedDate(text, today)).toBeUndefined()
    expect(typedDate('15/12/1998', today)).toEqual({ date: '1998-12-15' })
  })
})
