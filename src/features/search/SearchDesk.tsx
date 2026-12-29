import { ChevronLeft, Maximize2 } from 'lucide-react'
import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useReveal } from '../../components/reveal'
import { cx } from '../../components/ui'
import type { DayKey, Media } from '../../db/types'
import { MediaThumb } from '../attachments/MediaThumb'
import { CollectionPaper } from '../collections/CollectionLines'
import { isOnFuturo } from '../journal/address'
import { DayPaper } from '../journal/DayPaper'
import { FutureMonthPaper } from '../journal/FutureMonth'
import { pageKey } from '../journal/logic'
import { MonthPaper } from '../journal/MonthPage'
import { targetName, type Stop, type Target } from './rows'
import { FilterChips, SearchField } from './SearchField'
import { SearchList, useEscape, useWays } from './SearchList'
import { leaveSearchAt, originName, searchOrigin } from './session'
import type { Search } from './useSearch'

/** How long after the last letter the first result opens beside the list. */
const REST_MS = 250
/** The arrows held or pressed in a row go through the list alone; the page beside follows when they rest. */
const HURRY_MS = 160

/**
 * The search on the computer: the list at the left, with the field and the filters over it, and beside it the page of
 * the result chosen, which can be written on as anywhere. The first result is chosen by itself when the typing rests;
 * the arrows go through the others, Enter opens the whole page, and Esc goes back to the screen the search was opened
 * from (from the page beside, to the field first).
 */
export function SearchDesk({ search }: { search: Search }) {
  const { today, asked, ask, arrivals, index, found, asking, of, list, choose, stops, stopsNow, leftAt } = search
  const navigate = useNavigate()
  const column = useRef<HTMLElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const shown = useReveal(column)
  const { ways, windows, leave, remember, view } = useWays(search, (stop, event) => {
    remember()
    // Asked for in another tab or window, the browser opens it there.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    choose(stop.key)
  })
  const openWhole = (stop: Stop) => {
    remember()
    const address = ways.address(stop.target)
    if (address) void navigate(address)
    else if ('media' in stop.target) view(stop.target.media)
  }

  // Ready to be written on, whatever was there giving way to what is typed.
  useEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [arrivals])

  const chosen = stops.find((stop) => stop.key === list.chosen)
  const [beside, setBeside] = useState<Stop | undefined>(chosen)
  // Asked for something else, the first result is chosen once the typing rests. The page of the search before stays
  // until then, instead of going away and coming back at every letter.
  const first = stops[0]?.key
  // (So it is when the one chosen is gone and there is nothing beside: it was deleted on its whole page, or before opening it.)
  const undecided = found !== undefined && (list.chosen === undefined || (chosen === undefined && beside === undefined))
  const decide = useEffectEvent(() => (asking && first !== undefined ? choose(first) : setBeside(undefined)))
  useEffect(() => {
    if (!undecided) return
    const timer = setTimeout(decide, REST_MS)
    return () => clearTimeout(timer)
  }, [undecided, first, asking, of])
  // The page beside follows the choice. When the one chosen leaves the list (it was deleted on that page), the page stays.
  const follow = useEffectEvent(() => setBeside(chosen))
  const lastChoice = useRef(0)
  const chosenKey = chosen?.key
  useEffect(() => {
    if (chosenKey === undefined) return
    const now = performance.now()
    const hurried = now - lastChoice.current < HURRY_MS
    lastChoice.current = now
    if (!hurried) return follow()
    const timer = setTimeout(follow, HURRY_MS)
    return () => clearTimeout(timer)
  }, [chosenKey])

  // The keys. The arrows and Enter are the list's while the keyboard is on it, on the field or nowhere.
  const wasBeside = useRef(false)
  const at = stops.findIndex((stop) => stop.key === list.chosen)
  const lastAt = useRef(0)
  useEffect(() => {
    if (at >= 0) lastAt.current = at
  }, [at])
  const move = (by: 1 | -1) => {
    // From where the one chosen was, when it isn't in the list any more: the next one took its place.
    const next = at >= 0 ? at + by : lastAt.current + (by > 0 ? 0 : -1)
    const stop = stops[Math.min(Math.max(next, 0), stops.length - 1)]
    if (!stop) return
    choose(stop.key)
    const line = results.current?.querySelector<HTMLElement>(`[data-stop="${CSS.escape(stop.key)}"]`)
    line?.scrollIntoView({ block: 'nearest' })
    // The keyboard goes along with the choice, for Enter to open it, unless it is on the field.
    if (results.current?.contains(document.activeElement)) line?.focus({ preventScroll: true })
  }
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const on = document.activeElement
    if (document.querySelector('[role="dialog"]') || (on !== document.body && !column.current?.contains(on))) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      move(event.key === 'ArrowDown' ? 1 : -1)
    } else if (event.key === 'Enter') {
      const result = on?.closest<HTMLElement>('[data-stop]')?.dataset.stop
      if (wasBeside.current || (on !== field.current && on !== document.body && !result)) return
      event.preventDefault()
      const now = result ? stops : stopsNow()
      const stop = now.find(({ key }) => key === (result ?? list.chosen)) ?? now[0]
      if (stop) openWhole(stop)
    } else if (on !== field.current && event.key.length === 1 && event.key !== ' ') {
      // A letter typed on the list, or with the keyboard nowhere (a window just closed), goes to the field.
      field.current?.focus({ preventScroll: true })
    }
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => press(event)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  useEscape(() => {
    if (!wasBeside.current) return leave()
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  })

  // Back from a whole page, the list is where it was; asked for something else, it starts from its top.
  const read = found !== undefined
  const listOf = useRef<string>(undefined)
  useLayoutEffect(() => {
    if (!read || !results.current || listOf.current === of) return
    results.current.scrollTop = listOf.current === undefined ? (leftAt ?? 0) : 0
    listOf.current = of
  }, [read, of, leftAt])
  useLayoutEffect(() => {
    const list = results.current
    return () => {
      if (list) leaveSearchAt(list.scrollTop)
    }
  }, [])

  const origin = searchOrigin()
  const address = beside && ways.address(beside.target)
  return (
    <div className="flex h-dvh">
      <section
        ref={column}
        aria-label="Busca"
        onFocus={() => (wasBeside.current = false)}
        onPointerDown={() => (wasBeside.current = false)}
        className={cx('flex w-[360px] shrink-0 flex-col border-r border-line xl:w-[440px]', shown ? 'animate-enter' : 'opacity-0')}
      >
        <header className="shrink-0 pt-8 pr-5 pb-3 pl-(--g)">
          <Link to={origin} data-back="" title="Voltar (Esc)" className="hit mb-1 inline-flex items-center gap-0.5 text-sm text-ink-2 hover:text-ink">
            <ChevronLeft size={16} />
            {originName(origin)}
          </Link>
          <h1 className="mb-3 font-display text-[26px] leading-tight font-bold">Busca</h1>
          <SearchField ref={field} value={asked.text} onChange={(text) => ask({ text })} />
          <FilterChips filters={asked.filters} today={today} onChange={(filters) => ask({ filters })} className="mt-3" />
        </header>
        <div
          ref={results}
          onDoubleClick={(event) => {
            const key = (event.target as HTMLElement).closest<HTMLElement>('[data-stop]')?.dataset.stop
            const stop = stops.find((stop) => stop.key === key)
            if (stop) openWhole(stop)
          }}
          className="scroll-fade-y min-h-0 flex-1 overflow-y-auto pt-1 pr-5 pb-8 pl-(--g)"
        >
          <SearchList search={search} ways={ways} />
        </div>
      </section>
      <section
        aria-label="Página do resultado"
        onFocus={() => (wasBeside.current = true)}
        onPointerDown={() => {
          wasBeside.current = true
          // Something done on the page beside: this search led somewhere.
          remember()
        }}
        className="flex min-w-0 flex-1 flex-col"
      >
        {beside ? (
          <>
            <header className="flex shrink-0 items-end justify-between gap-4 px-8 pt-8 pb-4">
              <h2 className="min-w-0 truncate font-display text-xl leading-9 font-bold first-letter:uppercase">{index && targetName(beside.target, index, today)}</h2>
              {address && (
                <Link
                  to={address}
                  title="Abrir a página inteira (Enter)"
                  className="inline-flex h-9 shrink-0 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2"
                >
                  <Maximize2 size={15} />
                  Abrir página
                </Link>
              )}
            </header>
            <div key={targetKey(beside.target, today)} data-scroller="" className="flex min-h-0 flex-1 animate-fade flex-col overflow-y-auto px-8 pb-8">
              <Beside target={beside.target} today={today} onView={view} />
            </div>
          </>
        ) : (
          <div className="m-auto max-w-xs space-y-2 px-8 text-center text-sm text-muted">
            <p>O resultado escolhido abre aqui.</p>
            <p>↑ e ↓ passam por eles, Enter abre a página inteira e Esc volta.</p>
          </div>
        )}
      </section>
      {windows}
    </div>
  )
}

/** What is beside the list is the same sheet while this is the same: another line of the page only moves it. */
const targetKey = (target: Target, today: DayKey): string =>
  'media' in target ? `media:${target.media.id}` : `${pageKey(target.page)}${target.page.log === 'monthly' && !isOnFuturo(target.page.month, today, target.line) ? ':mês' : ''}`

/** The page of a result, at its line, or the attachment it is. What is typed in the search doesn't draw it again. */
const Beside = memo(function Beside({ target, today, onView }: { target: Target; today: DayKey; onView: (media: Media) => void }) {
  if ('media' in target) return <Attachment media={target.media} onView={() => onView(target.media)} />
  const { page, line } = target
  if (page.log === 'daily') return <DayPaper day={page.date} today={today} line={line} lineStays />
  if (page.log === 'collection') return <CollectionPaper id={page.collection} line={line} lineStays />
  return isOnFuturo(page.month, today, line) ? <FutureMonthPaper month={page.month} line={line} lineStays /> : <MonthPaper month={page.month} line={line} lineStays />
})

function Attachment({ media, onView }: { media: Media; onView: () => void }) {
  return (
    <div className="space-y-4">
      <button type="button" onClick={onView} aria-label="Ver em tela cheia" className="block overflow-hidden rounded-xl border border-line">
        <MediaThumb media={media} className="size-64" />
      </button>
      {media.transcript && <p className="max-w-prose text-sm whitespace-pre-wrap text-ink-2">{media.transcript}</p>}
    </div>
  )
}
