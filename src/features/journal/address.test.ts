import { describe, expect, it } from 'vitest'
import { pageAddress, REFLECTION_LINE, searchOf, withSearch } from './address'

const TODAY = '2026-12-18'

describe('pageAddress', () => {
  it('opens a day on Hoje, today being the screen itself', () => {
    expect(pageAddress({ log: 'daily', date: '2026-12-15' }, TODAY)).toBe('/?dia=2026-12-15')
    expect(pageAddress({ log: 'daily', date: TODAY }, TODAY)).toBe('/')
    expect(pageAddress({ log: 'daily', date: '2026-12-15' }, TODAY, 'e1')).toBe('/?dia=2026-12-15&linha=e1')
    expect(pageAddress({ log: 'daily', date: TODAY }, TODAY, 'e1')).toBe('/?linha=e1')
  })

  it('opens a month on Futuro while it is there, else on its own page', () => {
    expect(pageAddress({ log: 'monthly', month: '2026-12' }, TODAY, 'e1')).toBe('/futuro?mes=2026-12&linha=e1')
    expect(pageAddress({ log: 'future', month: '2027-12' }, TODAY, 'e1')).toBe('/futuro?mes=2027-12&linha=e1')
    expect(pageAddress({ log: 'monthly', month: '2026-11' }, TODAY, 'e1')).toBe('/mes/2026-11?linha=e1')
    expect(pageAddress({ log: 'monthly', month: '2028-01' }, TODAY)).toBe('/mes/2028-01')
  })

  it("opens a month's reflection on the month's own page, whatever the month", () => {
    expect(pageAddress({ log: 'monthly', month: '2026-12' }, TODAY, REFLECTION_LINE)).toBe('/mes/2026-12?linha=reflexao')
    expect(pageAddress({ log: 'daily', date: '2026-12-15' }, TODAY, REFLECTION_LINE)).toBe('/?dia=2026-12-15&linha=reflexao')
  })

  it('opens a collection, and a bullet of a repetition by its own id', () => {
    expect(pageAddress({ log: 'collection', collection: 'c1' }, TODAY, 'e1')).toBe('/colecoes/c1?linha=e1')
    const address = pageAddress({ log: 'daily', date: '2026-12-21' }, TODAY, 'e1~2026-12-21')
    expect(new URLSearchParams(address.split('?')[1]).get('linha')).toBe('e1~2026-12-21')
  })
})

describe('the way back to the search', () => {
  it('goes with the page opened, words, filters and all, and with the pages opened from it', () => {
    const search = searchOf({ pathname: '/busca', search: '?q=%23casa+dentista&filtro=abertas' })
    const page = withSearch('/?dia=2026-12-15&linha=e1', search)
    const [path, query] = page.split('?')
    expect(path).toBe('/')
    expect(new URLSearchParams(query).get('linha')).toBe('e1')
    expect(searchOf({ pathname: '/', search: `?${query}` })).toBe('q=%23casa+dentista&filtro=abertas')
    expect(searchOf({ pathname: '/futuro', search: `?${withSearch('/futuro', search).split('?')[1]}` })).toBe('q=%23casa+dentista&filtro=abertas')
  })

  it('is not there without a search, nor in the search itself', () => {
    expect(searchOf({ pathname: '/', search: '?dia=2026-12-15' })).toBeUndefined()
    expect(searchOf({ pathname: '/busca', search: '' })).toBeUndefined()
    expect(withSearch('/colecoes/c1', undefined)).toBe('/colecoes/c1')
    expect(withSearch('/busca?q=pneu', 'q=carro')).toBe('/busca?q=pneu')
  })
})
