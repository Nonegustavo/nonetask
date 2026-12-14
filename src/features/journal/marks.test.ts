import { describe, expect, it } from 'vitest'
import { entryMarks, extraSymbols, isMarkSymbol, markChange, signifiersOf } from './marks'

describe('signifiers', () => {
  it('always has * and !, with the meaning given to them, then the ones added once each', () => {
    expect(signifiersOf({})).toEqual([
      { symbol: '*', meaning: 'Prioridade' },
      { symbol: '!', meaning: 'Inspiração' },
    ])
    const list = signifiersOf({
      signifiers: [
        { symbol: '!', meaning: 'Ideia' },
        { symbol: '?', meaning: 'Pesquisar' },
        { symbol: '?', meaning: 'De novo' },
        { symbol: 'a', meaning: 'Letra não' },
        { symbol: 'o', meaning: 'Evento não' },
      ],
    })
    expect(list).toEqual([
      { symbol: '*', meaning: 'Prioridade' },
      { symbol: '!', meaning: 'Ideia' },
      { symbol: '?', meaning: 'Pesquisar' },
    ])
    expect(extraSymbols(list)).toEqual(['?'])
  })

  it('takes one character that is not a letter, digit, space or a bullet sign', () => {
    expect(isMarkSymbol('?')).toBe(true)
    expect(isMarkSymbol('❤️')).toBe(true)
    expect(isMarkSymbol('$$')).toBe(false)
    expect(isMarkSymbol('a')).toBe(false)
    expect(isMarkSymbol('3')).toBe(false)
    expect(isMarkSymbol('>')).toBe(false)
    expect(isMarkSymbol(' ')).toBe(false)
  })

  it('puts a signifier on a bullet and takes it off', () => {
    expect(entryMarks({ priority: true, marks: ['?'] })).toEqual(['*', '?'])
    expect(markChange({}, '*', true)).toEqual({ priority: true })
    expect(markChange({}, '!', false)).toEqual({ inspiration: undefined })
    expect(markChange({ marks: ['?'] }, '$', true)).toEqual({ marks: ['?', '$'] })
    expect(markChange({ marks: ['?'] }, '?', false)).toEqual({ marks: undefined })
  })
})
