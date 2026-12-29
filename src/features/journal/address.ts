import type { DayKey, MonthKey } from '../../db/types'
import { monthOf } from '../../lib/months'
import { futureLogMonths, type JournalPage } from './logic'

/** What `linha` says for a page's reflection, which is no bullet. */
export const REFLECTION_LINE = 'reflexao'

/** Whether a month is one of those on Futuro. The others, and every month's reflection, are on the month's own page. */
export const isOnFuturo = (month: MonthKey, today: DayKey, line?: string): boolean =>
  line !== REFLECTION_LINE && futureLogMonths(monthOf(today)).includes(month)

/**
 * The address a page opens by: a day on Hoje, a collection on its own page, and a month on Futuro or, when Futuro
 * doesn't have it (it has passed, or is too far ahead), on a page of its own. With `line`, the page opens at that
 * bullet, or at its reflection (REFLECTION_LINE: a month's is only on the month's own page).
 */
export function pageAddress(page: JournalPage, today: DayKey, line?: string): string {
  const params = new URLSearchParams()
  let path = '/'
  if (page.log === 'daily') {
    if (page.date !== today) params.set('dia', page.date)
  } else if (page.log === 'collection') path = `/colecoes/${page.collection}`
  else if (isOnFuturo(page.month, today, line)) {
    path = '/futuro'
    params.set('mes', page.month)
  } else path = `/mes/${page.month}`
  if (line) params.set('linha', line)
  return params.size > 0 ? `${path}?${params}` : path
}

/**
 * The search a screen belongs to, as the search's address has it (`q=dentista&filtro=abertas`): the one being made,
 * or the one that opened the page (`busca`), which has a way back to it above its title.
 */
export function searchOf({ pathname, search }: { pathname: string; search: string }): string | undefined {
  const own = pathname === '/busca' ? search.replace(/^\?/, '') : new URLSearchParams(search).get('busca')
  return own || undefined
}

/** An address with the search it was opened from, for the page there to have the way back to it. */
export const withSearch = (address: string, search: string | undefined): string =>
  search && !address.startsWith('/busca') ? `${address}${address.includes('?') ? '&' : '?'}busca=${encodeURIComponent(search)}` : address
