import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Page } from '../../components/ui'
import { screenScroller, scrollScreen } from '../../lib/scroll'
import { useWide } from '../../lib/useWide'
import { hasFilters } from './filters'
import { SearchDesk } from './SearchDesk'
import { FilterChips, SearchField } from './SearchField'
import { SearchList, useEscape, useWays } from './SearchList'
import { leaveSearchAt, originName, searchOrigin } from './session'
import { useSearch, type Search } from './useSearch'

/**
 * Every page at once: the pages by their names and dates, and the bullets, the reflections and what is attached by
 * their words and by the filters. On the phone it is a screen of its own, and a result opens its page, which has the
 * way back to the search as it was; on the computer the page of the result chosen is beside the list.
 */
export default function SearchPage() {
  const wide = useWide()
  const search = useSearch()
  return wide ? <SearchDesk search={search} /> : <SearchPhone search={search} />
}

function SearchPhone({ search }: { search: Search }) {
  const { today, asked, ask, found, of, leftAt } = search
  const field = useRef<HTMLInputElement>(null)
  const { ways, windows, leave, remember, view } = useWays(search, (stop) => {
    remember()
    if ('media' in stop.target) view(stop.target.media)
  })
  useEscape(leave)

  // The keyboard comes up for a search still to be written, not over one there to be read.
  const [blank] = useState(!asked.text.trim() && !hasFilters(asked.filters))
  useEffect(() => {
    if (blank) field.current?.focus()
  }, [blank])

  // Back from a result, the list is where it was; asked for something else, it starts from its top.
  const at = useRef<string>(undefined)
  const read = found !== undefined
  useLayoutEffect(() => {
    if (!read || at.current === of) return
    if (at.current !== undefined) scrollScreen(0)
    else if (leftAt) scrollScreen(leftAt)
    at.current = of
  }, [read, of, leftAt])
  useLayoutEffect(() => {
    const scroller = screenScroller()
    return () => leaveSearchAt(scroller.scrollTop)
  }, [])

  const origin = searchOrigin()
  return (
    <Page
      title="Busca"
      back={{ to: origin, label: originName(origin) }}
      bar={
        <div className="pb-3">
          <SearchField ref={field} value={asked.text} onChange={(text) => ask({ text })} />
          <FilterChips filters={asked.filters} today={today} onChange={(filters) => ask({ filters })} className="scroll-fade-x -mx-4 mt-1 overflow-x-auto px-4 py-1.5" />
        </div>
      }
    >
      <article
        className="paper flex-1"
        aria-label="O que foi achado"
        // Going down the list, the keyboard gives its room to it.
        onTouchMove={() => {
          if (document.activeElement === field.current) field.current?.blur()
        }}
      >
        <SearchList search={search} ways={ways} />
      </article>
      {windows}
    </Page>
  )
}
