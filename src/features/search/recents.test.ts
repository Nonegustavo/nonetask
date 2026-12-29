import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asFound, forgetSearch, recentSearches, rememberSearch, withRecent } from './recents'

describe('withRecent', () => {
  it('puts the latest on top, once, and keeps five', () => {
    expect(withRecent(['pneu', 'dentista'], 'viagem')).toEqual(['viagem', 'pneu', 'dentista'])
    expect(withRecent(['pneu', 'Dentista '.trim()], ' dentista ')).toEqual(['dentista', 'pneu'])
    expect(withRecent(['reuniao', 'pneu'], 'reunião')).toEqual(['reunião', 'pneu'])
    expect(withRecent(['a1', 'a2', 'a3', 'a4', 'a5'], 'a6')).toEqual(['a6', 'a1', 'a2', 'a3', 'a4'])
  })

  it('keeps nothing of a search without words', () => {
    expect(withRecent(['pneu'], '   ')).toEqual(['pneu'])
  })
})

describe('asFound', () => {
  it('has the right word in place of the one written wrong', () => {
    expect(asFound('consulta dentsita', { typed: ['dentsita'], used: ['dentista'] })).toBe('consulta dentista')
    expect(asFound('consulta dentista')).toBe('consulta dentista')
  })
})

describe('the recent searches of this device', () => {
  let stored: Record<string, string>
  beforeEach(() => {
    stored = {}
    vi.stubGlobal('localStorage', { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => (stored[key] = value) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('are remembered and forgotten one by one', () => {
    rememberSearch('pneu')
    rememberSearch('dentista')
    expect(recentSearches()).toEqual(['dentista', 'pneu'])
    expect(forgetSearch('pneu')).toEqual(['dentista'])
    expect(recentSearches()).toEqual(['dentista'])
  })

  it('are none when what is stored makes no sense', () => {
    stored['nonetask:recent-searches'] = '{"a":1}'
    expect(recentSearches()).toEqual([])
    stored['nonetask:recent-searches'] = 'x'
    expect(recentSearches()).toEqual([])
    stored['nonetask:recent-searches'] = '["pneu",3]'
    expect(recentSearches()).toEqual(['pneu'])
  })
})
