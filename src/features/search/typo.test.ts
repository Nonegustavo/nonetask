import { describe, expect, it } from 'vitest'
import { likely, mayBeWrong, oneOff, type Known } from './typo'

const known = (words: Record<string, number>) => new Map(Object.entries(words).map(([word, count]): [string, Known] => [word, { word, count }]))

describe('oneOff', () => {
  it('takes one letter wrong, missing, too many or swapped, and no more', () => {
    for (const typed of ['dentsita', 'dentixta', 'dentita', 'dentiista', 'entista', 'dentistas']) expect(oneOff(typed, 'dentista')).toBe(true)
    for (const typed of ['dentsiat', 'dentis', 'dantesta', 'detnsita']) expect(oneOff(typed, 'dentista')).toBe(false)
  })
})

describe('likely', () => {
  it('guesses whole words first, then the start of one, the ones written most before the others', () => {
    expect(likely('carta', known({ carga: 1, carte: 5, cartao: 2, cartaz: 9, banco: 9 }))).toEqual(['cartaz', 'carte', 'cartao', 'carga'])
    expect(likely('dentsi', known({ dentista: 3, denteado: 9 }))).toEqual(['dentista'])
  })

  it('has nothing to say of short words and numbers', () => {
    expect(mayBeWrong('pao')).toBe(false)
    expect(mayBeWrong('2026')).toBe(false)
    expect(mayBeWrong('banco')).toBe(true)
  })
})
