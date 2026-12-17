import { describe, expect, it } from 'vitest'
import { dictatedLines } from './dictation'

describe('dictated lines', () => {
  it('makes one line per sentence and per line break, without the final full stop', () => {
    expect(dictatedLines('Comprar pão. Ligar para a escola?  Pagar a luz!\nlevar o carro')).toEqual([
      'Comprar pão',
      'Ligar para a escola?',
      'Pagar a luz!',
      'levar o carro',
    ])
  })

  it('keeps a text without sentence ends as one line, and drops empty ones', () => {
    expect(dictatedLines('  reunião com a equipe amanhã  ')).toEqual(['reunião com a equipe amanhã'])
    expect(dictatedLines('\n \n')).toEqual([])
    expect(dictatedLines('E depois...')).toEqual(['E depois...'])
  })
})
