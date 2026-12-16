import { describe, expect, it } from 'vitest'
import { noteAppUrl, noteWebUrl } from './NoteLink'

describe('the link to a NoneNote note', () => {
  it('opens the note on the website and in the app', () => {
    expect(noteWebUrl('abc-123')).toBe('https://nonegustavo.github.io/nonenote/#/nota/abc-123')
    expect(noteAppUrl('abc-123')).toBe('nonenote://app/nota/abc-123')
  })

  it('keeps an odd id inside the address', () => {
    expect(noteWebUrl('a/b?c')).toBe('https://nonegustavo.github.io/nonenote/#/nota/a%2Fb%3Fc')
  })
})
