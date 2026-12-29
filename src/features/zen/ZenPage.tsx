import { X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useTheme } from '../../components/Layout'
import { IconButton, cx } from '../../components/ui'
import { usePage, useSettings } from '../../db/hooks'
import { formatDay } from '../../lib/dates'
import { isAndroidApp } from '../../lib/platform'
import { scrollScreen } from '../../lib/scroll'
import { useToday } from '../../lib/useToday'
import { Bullets } from '../journal/Bullets'
import type { JournalPage } from '../journal/logic'
import { LinkedLines } from '../linked/LinkedLines'
import { useWithSearch } from '../search/way'
import { isDoubleTap, type Tap } from './zen'

/** How long the way out is shown when the screen opens, before it fades. */
const HINT_MS = 2600

/**
 * Modo zen: the day's page alone, as it is in the app (the dot grid, its bullets, the line to write on),
 * without the menu, the week or anything else around it. The way out is the X at the top, Esc on the
 * computer, a double tap on the empty space around the page, or the phone's back. It says so for a
 * moment when it opens, then fades. Whether the other apps' lines (NoneFit, NoneCash) come too is in
 * Ajustes > Diário (off by default).
 */
export default function ZenPage() {
  useTheme()
  const today = useToday()
  const [params] = useSearchParams()
  const asked = params.get('dia')
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today
  const page: JournalPage = { log: 'daily', date: day }
  const entries = usePage(page)
  const { zenLinked: withLinked } = useSettings()

  const navigate = useNavigate()
  const withSearch = useWithSearch()
  const fromPage = !!(useLocation().state as { fromPage?: true } | null)?.fromPage
  const leave = useRef(() => {})
  // Back to the day's page it was opened from. Reached any other way (its address, or leaving the search opened over
  // it, which would be what is behind it), it goes to that day.
  leave.current = () => {
    // (In the Android app there is no history to go back in: src/lib/back.ts.)
    if (fromPage && !isAndroidApp()) navigate(-1)
    else navigate(withSearch(day === today ? '/' : `/?dia=${day}`), { replace: true })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A sheet open over the page closes first, and bullets marked are let go.
      if (event.key === 'Escape' && !document.querySelector('[role="dialog"], [data-selecting]')) leave.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // The screen opens at its top, like any other.
  useEffect(() => {
    scrollScreen(0)
  }, [])

  const [hint, setHint] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setHint(false), HINT_MS)
    return () => clearTimeout(timer)
  }, [])
  const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches

  // A double tap on the empty space around the page (not on the page) leaves.
  const lastTap = useRef<Tap>(undefined)
  function tapped(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('article, button, a, input, [role="dialog"]')) {
      lastTap.current = undefined
      return
    }
    const tap = { x: event.clientX, y: event.clientY, at: event.timeStamp }
    if (isDoubleTap(lastTap.current, tap)) {
      lastTap.current = undefined
      leave.current()
    } else lastTap.current = tap
  }

  return (
    <div
      data-tone="today"
      data-scroller=""
      // The phone's Back leaves it, as Esc does.
      data-closes-on-back=""
      onPointerUp={tapped}
      className="flex min-h-dvh touch-manipulation flex-col bg-plane px-3 pt-[max(env(safe-area-inset-top),1rem)] pb-[max(env(safe-area-inset-bottom),1rem)] max-lg:h-dvh max-lg:overflow-y-auto max-lg:overscroll-contain sm:px-6 lg:py-8"
    >
      <h1 className="sr-only">Modo zen, {formatDay(day)}</h1>
      <div className="mx-auto flex w-full max-w-3xl flex-1 shrink-0 flex-col">
        <div className="mb-2 flex justify-end">
          <IconButton label="Sair do modo zen" onClick={() => leave.current()} className="text-muted">
            <X size={20} />
          </IconButton>
        </div>
        <article className="paper flex-1" aria-label={formatDay(day)}>
          {/* As on the day's page: the day's number, big, and the weekday and the month beside it. */}
          <header className="mb-(--g) flex h-[calc(var(--g)*2)] items-center gap-2.5">
            <span className="-ml-1 bg-paper px-1 font-display text-[46px] leading-none font-bold text-accent-ink tabular-nums">{Number(day.slice(8))}</span>
            <div className="min-w-0 flex-1">
              <p className="w-fit max-w-full truncate bg-paper pr-1.5 pl-1 font-display text-xl leading-tight font-semibold first-letter:uppercase">
                {formatDay(day, 'EEEE')}
              </p>
              <p className="w-fit max-w-full truncate bg-paper pr-1.5 pl-1 text-[13px] text-ink-2">{formatDay(day, "MMMM 'de' yyyy")}</p>
            </div>
          </header>
          {withLinked && <LinkedLines day={day} today={today} />}
          <Bullets page={page} entries={entries} empty="" adder={{}} />
        </article>
      </div>
      <p
        aria-live="polite"
        className={cx(
          'pointer-events-none fixed inset-x-0 bottom-[max(env(safe-area-inset-bottom),1.5rem)] text-center text-sm text-muted transition-opacity duration-700',
          hint ? 'opacity-100' : 'opacity-0',
        )}
      >
        {hint && (fine ? 'Esc, o X ou dois cliques fora da página para sair' : 'O X ou dois toques fora da página para sair')}
      </p>
    </div>
  )
}
