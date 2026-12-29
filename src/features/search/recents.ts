import { fold } from '../../lib/fold'

/** Kept on this device only: the last searches that led to a result, the latest first. */
const KEY = 'nonetask:recent-searches'
const MOST = 5

/** The list with a search on top of it, the same one written another way going away. */
export function withRecent(list: readonly string[], query: string): string[] {
  const words = query.replace(/\s+/g, ' ').trim()
  if (!words) return [...list]
  return [words, ...list.filter((other) => fold(other) !== fold(words))].slice(0, MOST)
}

/** What was typed, with the words used in place of the ones written wrong: what is worth finding again. */
export const asFound = (query: string, correction?: { typed: readonly string[]; used: readonly string[] }): string =>
  correction
    ? query
        .split(/(\s+)/)
        .map((word) => correction.used[correction.typed.indexOf(word)] ?? word)
        .join('')
    : query

export function recentSearches(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((query) => typeof query === 'string').slice(0, MOST) : []
  } catch {
    return []
  }
}

function keep(list: string[]): string[] {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // They last while the app is open.
  }
  return list
}

export const rememberSearch = (query: string): string[] => keep(withRecent(recentSearches(), query))

export const forgetSearch = (query: string): string[] => keep(recentSearches().filter((other) => other !== query))
