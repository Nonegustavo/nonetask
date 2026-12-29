import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { db, SETTINGS_ID } from '../../db/schema'
import { holidaySettings } from '../../lib/holidays'
import { useToday } from '../../lib/useToday'
import { searchOf } from '../journal/address'
import { hasFilters, readFilters, searchAddress, type Filters } from './filters'
import { readWords } from './query'
import { sectionsOf, SHOWN, stopsOf, type Stop } from './rows'
import { buildIndex, look, type SearchRows } from './search'
import { lastRows, leaveSearch, leftSearch } from './session'

/** What is asked: the words, as typed, and the filters. */
export interface Asked {
  text: string
  filters: Filters
}

const readAddress = (query: string): Asked => {
  const params = new URLSearchParams(query)
  return { text: params.get('q') ?? '', filters: readFilters(params) }
}

const addressOf = ({ text, filters }: Asked): string => searchAddress(text, filters)

/** Everything written on this device, read again when any of it changes. */
async function readRows(): Promise<SearchRows> {
  const [entries, reflections, collections, media, settings] = await Promise.all([
    db.entries.toArray(),
    db.reflections.toArray(),
    db.collections.toArray(),
    db.media.toArray(),
    db.settings.get(SETTINGS_ID),
  ])
  return { entries, reflections, collections, media, holidays: holidaySettings(settings?.holidays) }
}

/** How the list is: the groups and the dates opened, how many results show, and the one chosen (on the computer). */
interface List {
  of: string
  open: ReadonlySet<string>
  limit: number
  chosen?: string
}

/**
 * The search, for its two screens (the phone's and the computer's). What is asked stays in the address, so a page
 * opened from it knows the way back; coming back, the list is as it was left (session.ts).
 */
export function useSearch() {
  const today = useToday()
  const location = useLocation()
  const how = useNavigationType()
  const navigate = useNavigate()
  const [left] = useState(() => leftSearch(searchOf(location)))

  const [asked, setAsked] = useState(() => readAddress(location.search))
  // The address follows what is asked, and says so. One put there by something else (a tag tapped on the page beside,
  // the menu, the browser's back) is what says what is asked.
  const [arrivals, setArrivals] = useState(0)
  useEffect(() => {
    if (how !== 'POP' && (location.state as { asked?: true } | null)?.asked) return
    setAsked(readAddress(location.search))
    setArrivals((n) => n + 1)
  }, [location, how])
  const ask = (next: Partial<Asked>) => {
    const now = { ...asked, ...next }
    setAsked(now)
    void navigate(addressOf(now), { replace: true, state: { asked: true } })
  }

  const rows = useLiveQuery(readRows, [], lastRows())
  const index = useMemo(() => rows && buildIndex(rows), [rows])
  // Typing never waits for the list: it follows as soon as it can.
  const settled = useDeferredValue(asked)
  const of = addressOf(settled)
  const shown = useRef<{ of: string; copies: ReadonlyMap<string, string> }>(left && { of, copies: left.kept })
  const found = useMemo(
    () => index && look(index, settled.text, settled.filters, today, shown.current?.of === of ? shown.current.copies : undefined),
    // The copies shown until now are read when something else asks for the list again; they don't ask by themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [index, of, today],
  )
  useEffect(() => {
    if (found) shown.current = { of, copies: found.shown }
  }, [found, of])

  const [list, setList] = useState<List>({ of, open: left?.open ?? new Set(), limit: left?.limit ?? SHOWN, chosen: left?.chosen })
  if (list.of !== of) setList({ of, open: new Set(), limit: SHOWN })

  // Kept as it goes, for the list to be found like this when a page opened from it is left.
  const query = of.split('?')[1] ?? ''
  useEffect(() => {
    if (rows && found) leaveSearch({ search: query, open: list.open, limit: list.limit, chosen: list.chosen, kept: found.shown, rows })
  }, [query, list, found, rows])

  const toggleOpen = useCallback((key: string) => {
    setList((now) => {
      const open = new Set(now.open)
      if (!open.delete(key)) open.add(key)
      return { ...now, open }
    })
  }, [])
  const showMore = useCallback(() => setList((now) => ({ ...now, limit: now.limit + SHOWN })), [])
  const choose = useCallback((chosen: string) => setList((now) => ({ ...now, chosen })), [])

  const { sections, more } = useMemo(() => (found ? sectionsOf(found, list.open, list.limit) : { sections: [], more: 0 }), [found, list.open, list.limit])
  const stops = useMemo(() => stopsOf(sections, list.open, today), [sections, list.open, today])

  return {
    today,
    asked,
    ask,
    /** Changes each time the screen is opened with a search of its own, instead of one asked for here. */
    arrivals,
    index,
    found,
    /** Whether there is something to look for: with nothing typed and no filter, the screen offers where to start. */
    asking: readWords(settled.text).length > 0 || hasFilters(settled.filters),
    /** The search the list is of, changing when it is asked for something else: its address, and what the pages opened from it carry of it. */
    of,
    query,
    list,
    sections,
    more,
    /** What of the list leads somewhere, from top to bottom. */
    stops,
    /** The same for what is asked this very moment, when the list hasn't caught up with the typing yet. */
    stopsNow: (): Stop[] => {
      if (settled === asked || !index) return stops
      const now = look(index, asked.text, asked.filters, today)
      return stopsOf(sectionsOf(now, new Set(), SHOWN).sections, new Set(), today)
    },
    toggleOpen,
    showMore,
    choose,
    /** How far down the list was when it was left for a result. */
    leftAt: left?.scroll,
  }
}

export type Search = ReturnType<typeof useSearch>
