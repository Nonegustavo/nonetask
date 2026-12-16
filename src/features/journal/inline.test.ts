import { describe, expect, it } from 'vitest'
import { hasInline, inlineParts, plainText } from './inline'

describe('inline formatting', () => {
  it('reads bold, italic and underline, keeping the symbols as parts', () => {
    expect(inlineParts('a **b** c')).toEqual([
      { text: 'a ' },
      { text: '**', mark: true },
      { text: 'b', bold: true },
      { text: '**', mark: true },
      { text: ' c' },
    ])
    expect(plainText('*um* _dois_ __três__ **quatro**')).toBe('um dois três quatro')
    expect(inlineParts('__x__')[1]).toEqual({ text: 'x', underline: true })
    expect(inlineParts('*x*')[1]).toEqual({ text: 'x', italic: true })
  })

  it('nests', () => {
    expect(inlineParts('**a *b***').filter((p) => !p.mark)).toEqual([
      { text: 'a ', bold: true },
      { text: 'b', bold: true, italic: true },
    ])
  })

  it('gives the text back whole', () => {
    for (const text of ['**a** *b* __c__ _d_', 'nome_do_arquivo', '2 * 3 * 4', '* solto', '**aberto', 'a ** b **']) {
      expect(inlineParts(text).map((p) => p.text).join('')).toBe(text)
    }
  })

  it('leaves alone what is not formatting', () => {
    expect(hasInline('nome_do_arquivo')).toBe(false)
    expect(hasInline('2 * 3 * 4')).toBe(false)
    expect(hasInline('**aberto')).toBe(false)
    expect(hasInline('a ** b **')).toBe(false)
  })
})
