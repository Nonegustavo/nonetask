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
        { symbol: 'a', meaning: 'Letra' },
        { symbol: 'o', meaning: 'Outro' },
      ],
    })
    expect(list).toEqual([
      { symbol: '*', meaning: 'Prioridade' },
      { symbol: '!', meaning: 'Ideia' },
      { symbol: '?', meaning: 'Pesquisar' },
      { symbol: 'a', meaning: 'Letra' },
      { symbol: 'o', meaning: 'Outro' },
    ])
    expect(extraSymbols(list)).toEqual(['?'])
  })

  it('reads at the start of a line only the symbols that are not letters, digits or bullet signs', () => {
    const list = signifiersOf({ signifiers: [{ symbol: 'A', meaning: 'Aula' }, { symbol: '7', meaning: 'Sete' }, { symbol: '>', meaning: 'x' }, { symbol: '$', meaning: 'Dinheiro' }] })
    expect(list.map((s) => s.symbol)).toEqual(['*', '!', 'A', '7', '>', '$'])
    expect(extraSymbols(list)).toEqual(['$'])
  })

  it('takes any one character but a space', () => {
    expect(isMarkSymbol('?')).toBe(true)
    expect(isMarkSymbol('❤️')).toBe(true)
    expect(isMarkSymbol('$$')).toBe(false)
    expect(isMarkSymbol('a')).toBe(true)
    expect(isMarkSymbol('3')).toBe(true)
    expect(isMarkSymbol('>')).toBe(true)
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
