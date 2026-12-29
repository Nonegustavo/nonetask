import { describe, expect, it } from 'vitest'
import { leaveSearch, leaveSearchAt, leftSearch, lastRows, originName, originOf, searchOrigin, watchOrigin } from './session'

const at = (address: string) => {
  const [pathname, query] = address.split('?')
  return { pathname, search: query ? `?${query}` : '' }
}

describe('originOf', () => {
  it('is the screen itself, without what only opened it a certain way', () => {
    expect(originOf(at('/'))).toBe('/')
    expect(originOf(at('/?anotar=1'))).toBe('/')
    expect(originOf(at('/?dia=2026-12-15&linha=e1'))).toBe('/?dia=2026-12-15')
    expect(originOf(at('/colecoes/c1'))).toBe('/colecoes/c1')
  })

  it('is never the search, a page it opened or a month only it leads to', () => {
    for (const address of ['/busca', '/busca?q=pneu', '/?dia=2026-12-15&busca=q%3Dpneu', '/mes/2026-11?linha=e1']) expect(originOf(at(address))).toBeUndefined()
  })
})

describe('originName', () => {
  it('names the screen the search goes back to', () => {
    expect(originName('/')).toBe('Hoje')
    expect(originName('/?dia=2026-12-15')).toBe('15 de dezembro')
    expect(originName('/futuro?mes=2027-02')).toBe('Futuro')
    expect(originName('/colecoes')).toBe('Coleções')
    expect(originName('/colecoes/c1')).toBe('Coleção')
  })
})

describe('the search, left and found again', () => {
  const rows = { entries: [], reflections: [], collections: [], media: [] }
  const state = { search: 'q=pneu', open: new Set(['ahead']), limit: 100, kept: new Map(), rows }

  it('stays as it was through the pages it opens, and is let go on any other screen', () => {
    let see: (state: { location: { pathname: string; search: string } }) => void = () => {}
    const router = { state: { location: at('/futuro') }, subscribe: (listener: typeof see) => (see = listener) }
    const go = (address: string) => see({ location: at(address) })
    watchOrigin(router)
    expect(searchOrigin()).toBe('/futuro')
    go('/busca?q=pneu')
    leaveSearch(state)
    leaveSearchAt(420)
    leaveSearch({ ...state, limit: 200 })
    go('/?dia=2026-12-15&linha=e1&busca=q%3Dpneu')
    go('/colecoes/c1?busca=q%3Dpneu')
    expect(searchOrigin()).toBe('/futuro')
    expect(leftSearch('q=pneu')).toEqual({ ...state, limit: 200, scroll: 420 })
    expect(leftSearch('q=carro')).toBeUndefined()
    expect(lastRows()).toBe(rows)
    leaveSearch({ ...state, search: 'q=carro' })
    expect(leftSearch('q=carro')?.scroll).toBe(0)
    go('/revisao')
    expect(searchOrigin()).toBe('/revisao')
    expect(leftSearch('q=pneu')).toBeUndefined()
    expect(lastRows()).toBeUndefined()
  })
})
