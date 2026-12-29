import { describe, expect, it } from 'vitest'
import { readWords, typingTag, withTag } from './query'

describe('readWords', () => {
  it('folds each word and leaves out the quotes and commas around it', () => {
    expect(readWords('  Reunião, "Condomínio" ')).toEqual([{ text: 'reuniao' }, { text: 'condominio' }])
    expect(readWords('   ')).toEqual([])
  })

  it('reads a # as a tag, and a # alone as nothing yet', () => {
    expect(readWords('#Livro pintar')).toEqual([{ text: 'livro', tag: true }, { text: 'pintar' }])
    expect(readWords('#')).toEqual([])
  })

  it('reads a time by how it starts, and leaves a plain number a word', () => {
    expect(readWords('14:30')).toEqual([{ text: '14:30', starts: '14:30' }])
    expect(readWords('9h')).toEqual([{ text: '9h', starts: '09:' }])
    expect(readWords('9h3')).toEqual([{ text: '9h3', starts: '09:3' }])
    expect(readWords('14 30h 14:75')).toEqual([{ text: '14' }, { text: '30h' }, { text: '14:75' }])
  })
})

describe('typingTag', () => {
  it('is the tag at the end of the query, still being typed', () => {
    expect(typingTag('#')).toBe('')
    expect(typingTag('reunião #Tra')).toBe('tra')
    expect(typingTag('#casa ')).toBeUndefined()
    expect(typingTag('a#b')).toBeUndefined()
  })

  it('is written whole when one is picked', () => {
    expect(withTag('reunião #tra', 'trabalho')).toBe('reunião #trabalho ')
    expect(withTag('#', 'casa')).toBe('#casa ')
  })
})
