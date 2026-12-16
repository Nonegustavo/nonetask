import { describe, expect, it } from 'vitest'
import { weekRange } from './dates'

describe('weekRange', () => {
  it('semana dentro de um mês', () => {
    expect(weekRange('2026-12-16')).toBe('13 a 19 de dez')
    expect(weekRange('2026-12-13')).toBe('13 a 19 de dez')
    expect(weekRange('2026-12-19')).toBe('13 a 19 de dez')
  })

  it('semana que passa de um mês para o outro', () => {
    expect(weekRange('2026-12-30')).toBe('27 de dez a 2 de jan')
    expect(weekRange('2026-10-01')).toBe('27 de set a 3 de out')
  })
})
