import { describe, expect, it } from 'vitest'
import { openingCollection } from './last'

describe('openingCollection', () => {
  const list = [{ id: 'velha', archived: true }, { id: 'livros' }, { id: 'obra' }]

  it('opens on the last one open', () => {
    expect(openingCollection(list, 'obra')).toBe('obra')
    expect(openingCollection(list, 'velha')).toBe('velha')
  })

  it('opens on the first of the list when that one is gone, or none was open', () => {
    expect(openingCollection(list, 'apagada')).toBe('livros')
    expect(openingCollection(list, undefined)).toBe('livros')
  })

  it('has nothing to open without collections', () => {
    expect(openingCollection([], 'obra')).toBeUndefined()
    expect(openingCollection([{ id: 'velha', archived: true }], undefined)).toBeUndefined()
  })
})
