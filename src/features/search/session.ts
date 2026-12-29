import type { DayKey } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { searchOf } from '../journal/address'
import type { SearchRows } from './search'

interface Place {
  pathname: string
  search: string
}

/**
 * Where leaving the search leads: the last screen that was neither the search nor a page it opened. A month's own
 * page isn't one either: no menu has it, and its way back leads here too.
 */
let origin = '/'

/** How the search was left when a result was opened, to be found the same coming back. Its words and filters are in its address. */
export interface Left {
  /** The search it is of (what `searchOf` gives). */
  search: string
  /** How far down the list was. */
  scroll: number
  /** The groups and the dates opened, and how many results showed. */
  open: ReadonlySet<string>
  limit: number
  /** The copies that showed, and the result chosen on the computer. */
  kept: ReadonlyMap<string, string>
  chosen?: string
  /** What was read, for the list to be there at once. */
  rows: SearchRows
}

let left: Left | undefined

/** The screen the search was opened from, as an address: without what only opened that screen a certain way (the field ready, a bullet). */
export function originOf({ pathname, search }: Place): string | undefined {
  if (pathname === '/busca' || pathname.startsWith('/mes/') || searchOf({ pathname, search })) return undefined
  const params = new URLSearchParams(search)
  for (const once of ['anotar', 'linha']) params.delete(once)
  return params.size > 0 ? `${pathname}?${params}` : pathname
}

/** Keeps the screen the search is opened from as the app moves; on any screen of its own, what the search was like is let go. */
export function watchOrigin(router: { state: { location: Place }; subscribe: (listener: (state: { location: Place }) => void) => unknown }): void {
  const see = (place: Place) => {
    const here = originOf(place)
    if (here === undefined) return
    origin = here
    left = undefined
  }
  see(router.state.location)
  router.subscribe((state) => see(state.location))
}

export const searchOrigin = (): string => origin

const NAMES: Record<string, string> = {
  '/': 'Hoje',
  '/zen': 'Modo zen',
  '/revisao': 'Revisão',
  '/futuro': 'Futuro',
  '/colecoes': 'Coleções',
  '/ajustes': 'Ajustes',
  '/lixeira': 'Lixeira',
  '/anexos': 'Anexos',
}

/** The name of that screen, for the way back to it: "Futuro", "15 de dezembro". */
export function originName(address: string): string {
  const [path, query] = address.split('?')
  const day: DayKey | null = new URLSearchParams(query).get('dia')
  if (path === '/' && day) return formatDay(day, "d 'de' MMMM")
  return NAMES[path] ?? (path.startsWith('/colecoes/') ? 'Coleção' : 'Voltar')
}

/** Keeps how the search is, for when it is left. Another search starts from its top. */
export function leaveSearch(state: Omit<Left, 'scroll'>): void {
  left = { ...state, scroll: left?.search === state.search ? left.scroll : 0 }
}

/** Keeps how far down its list is. */
export function leaveSearchAt(scroll: number): void {
  if (left) left = { ...left, scroll }
}

/** How this same search was left, if it was left for one of its results. */
export const leftSearch = (search: string | undefined): Left | undefined => (search && left?.search === search ? left : undefined)

/** What the search had read, whatever was asked, while the app hasn't gone on to another screen. */
export const lastRows = (): SearchRows | undefined => left?.rows
