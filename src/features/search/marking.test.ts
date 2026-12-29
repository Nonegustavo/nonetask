import { describe, expect, it } from 'vitest'
import { foldMap } from '../../lib/fold'
import { cutAt } from '../../lib/ranges'
import { markWords, phraseAround } from './marking'
import { readWords } from './query'

/** The text with [ ] around what is marked. */
const marked = (text: string, query: string) =>
  cutAt(text, markWords(text, readWords(query)))
    .map((piece) => (piece.found ? `[${piece.text}]` : piece.text))
    .join('')

describe('foldMap', () => {
  it('knows where each folded letter is, with accents written in one piece or two', () => {
    expect(foldMap('Ação').folded).toBe('acao')
    const apart = 'Ação'.normalize('NFD')
    expect(foldMap(apart).folded).toBe('acao')
    expect(marked(apart, 'acao')).toBe(`[${apart}]`)
  })
})

describe('markWords', () => {
  it('marks every place a word is, accents and case aside, joining the ones that touch', () => {
    expect(marked('Reunião com a Ana sobre a reunião', 'reuniao ana')).toBe('[Reunião] com a [Ana] sobre a [reunião]')
    expect(marked('Passagem', 'pass sagem')).toBe('[Passagem]')
    expect(marked('🎉 Festa', 'festa')).toBe('🎉 [Festa]')
    expect(marked('nada', 'outra')).toBe('nada')
  })

  it('marks a tag whole, and only the tag', () => {
    expect(marked('livro #Livro e #livros', '#livro')).toBe('livro [#Livro] e #livros')
  })
})

describe('phraseAround', () => {
  const long = 'Hoje choveu o dia inteiro e fiquei em casa arrumando as gavetas.\nDe tarde levei o carro na oficina, voltei a pé e ainda passei no mercado antes de fechar.'
  it('shows the words around the one found, on one line, cut at the spaces', () => {
    const { text, found } = phraseAround(long, readWords('oficina'), 60)
    expect(text).toBe('…De tarde levei o carro na oficina, voltei a pé e ainda…')
    expect(text.slice(found[0].from, found[0].to)).toBe('oficina')
  })

  it('starts at the beginning when the word is near it, or when there is none', () => {
    expect(phraseAround(long, readWords('choveu'), 30).text).toBe('Hoje choveu o dia inteiro e…')
    expect(phraseAround('Curto', [], 30).text).toBe('Curto')
  })
})
