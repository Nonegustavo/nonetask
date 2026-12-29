import { describe, expect, it } from 'vitest'
import { NO_FILTERS, searchAddress } from '../search/filters'
import { hasTags, tagLink, tagParts, tagsOf } from './tags'

describe('tags', () => {
  it('finds #tags after a space or at the start', () => {
    expect(tagParts('#casa limpar o #Fogão hoje')).toEqual([
      { text: '#casa', tag: 'casa' },
      { text: ' limpar o ' },
      { text: '#Fogão', tag: 'Fogão' },
      { text: ' hoje' },
    ])
    expect(tagsOf('ler #livro e #ideia-boa, #livro')).toEqual(['livro', 'ideia-boa'])
  })

  it('leaves alone what is not a tag', () => {
    for (const text of ['item #1', 'a#b', 'só #', 'C# e F#']) expect(hasTags(text)).toBe(false)
  })

  it('gives the text back whole', () => {
    for (const text of ['#a b #c', 'x (#y) z', 'nada aqui']) expect(tagParts(text).map((p) => p.text).join('')).toBe(text)
  })

  it('leads to the search of it, by the address the search itself has', () => {
    for (const tag of ['livro', 'ideia-boa', 'Fogão']) expect(tagLink(tag)).toBe(searchAddress(`#${tag} `, NO_FILTERS))
  })
})
