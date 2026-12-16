import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SwipePager } from '../../components/SwipePager'
import { cx } from '../../components/ui'
import { useDayCounts } from '../../db/hooks'
import type { MonthKey } from '../../db/types'
import { formatDay, parseDay, shiftDay, weekStart, type DayKey } from '../../lib/dates'
import { feedback } from '../../lib/haptics'
import { dayOfMonth, monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { drawerTarget } from './drawer'

/** No more dots than this under a day: past it, the day is just full. */
const MAX_DOTS = 5

/** The weekdays in three letters, Sunday first, for the phone's narrow strip ("EEE" in Portuguese gives "segunda"). */
export const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const

/** How long the month's drawer takes to open or close on its own (a tap, or let go). */
const DRAWER_MS = 260
const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The week before or after, by its Sunday. */
const nextWeek = (first: DayKey, side: -1 | 1) => shiftDay(first, side * 7)
/** Day and month keys sort as text. */
const byKey = (a: string, b: string) => a.localeCompare(b)

/**
 * The week at the top of the day's page: each day with its number, its weekday and a little dot for
 * each bullet on it (up to five). The day shown is on the orange; tapping another day turns to it.
 * It stays at the top of the screen while the page scrolls under it, below the phone's status bar: a
 * strip of the background stays under the status bar, so the page doesn't show through it.
 *
 * The arrows at its ends, and a sideways swipe on it, look at the week before or after without
 * changing the day shown; the page turning to another day brings that day's week back.
 *
 * Under it, a handle pulls the month down like a drawer, following the finger both ways (a tap opens
 * or closes it too). The month's days look just like the week's, the same size, with the weekday in
 * each; the rest of the screen goes dark behind it, and a tap there closes it. Its own arrows, or a
 * swipe on it, turn the month; a day turns the page to it.
 */
export function WeekStrip({ day, today, onPick }: { day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  // The week looked at, for the day it was looked from: the page turning to another day brings its week back.
  const [weekView, setWeekView] = useState<{ from: DayKey; week: DayKey }>()
  const week = weekView?.from === day ? weekView.week : weekStart(day)
  const lookAt = useCallback((next: DayKey) => setWeekView({ from: day, week: next }), [day])
  const drawWeek = useCallback(
    (first: DayKey) => <WeekRow first={first} day={day} today={today} onPick={onPick} />,
    [day, today, onPick],
  )

  return (
    <MonthDrawer day={day} today={today} week={week} onPick={onPick}>
      <div className="flex gap-1 lg:gap-2">
        <Arrow side={-1} label="Semana anterior" onClick={() => lookAt(nextWeek(week, -1))} tall />
        {/* Clipped, so the week sliding in doesn't show past the strip's ends; room for the rings. */}
        <div className="-my-1 min-w-0 flex-1 overflow-hidden py-1">
          <SwipePager value={week} neighbor={nextWeek} compare={byKey} onChange={lookAt} bleed={false} ahead>
            {drawWeek}
          </SwipePager>
        </div>
        <Arrow side={1} label="Próxima semana" onClick={() => lookAt(nextWeek(week, 1))} tall />
      </div>
    </MonthDrawer>
  )
}

/** One week's seven days, in a row. */
function WeekRow({ first, day, today, onPick }: { first: DayKey; day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(first, i))
  const counts = useDayCounts(days[0], days[6])
  return (
    <div className="flex gap-1 lg:gap-2">
      {days.map((key) => (
        <DayCell key={key} day={key} shown={key === day} today={today} count={counts?.get(key) ?? 0} onPick={onPick} />
      ))}
    </div>
  )
}

/**
 * One day of the strip or of the month: its number, its weekday and its dots. The same in both, so the
 * month's days are the week's days. `inWeek` tints the days of the week of the day shown, in the month.
 */
function DayCell({
  day,
  shown,
  today,
  count,
  inWeek,
  onPick,
}: {
  day: DayKey
  shown: boolean
  today: DayKey
  count: number
  inWeek?: boolean
  onPick: (day: DayKey) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(day)}
      aria-current={shown ? 'date' : undefined}
      aria-label={`${formatDay(day, "EEEE, d 'de' MMMM")}${day === today ? ', hoje' : ''}${count ? `, ${count} ${count === 1 ? 'anotação' : 'anotações'}` : ''}`}
      className={cx(
        'flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl transition lg:flex-row lg:gap-2.5',
        shown
          ? 'bg-accent text-on-accent'
          : cx('text-ink hover:bg-surface-2', inWeek ? 'bg-accent/10' : 'bg-surface', day === today && 'ring-1 ring-accent/60 ring-inset'),
      )}
    >
      <span className={cx('font-display text-xl leading-none font-bold tabular-nums lg:text-[26px]', !shown && day === today && 'text-accent-ink')}>
        {Number(day.slice(8))}
      </span>
      <span className="flex flex-col items-center gap-1 lg:items-start">
        <span className={cx('text-[10px] leading-none font-semibold tracking-[0.06em] uppercase lg:text-xs', shown ? 'text-on-accent' : 'text-ink-2')}>
          <span className="lg:hidden">{WEEKDAY_SHORT[parseDay(day).getDay()]}</span>
          <span className="hidden lg:inline">{formatDay(day, 'EEE')}</span>
        </span>
        <Dots count={count} shown={shown} />
      </span>
    </button>
  )
}

/** Up to five dots under a day, one for each bullet on it. */
function Dots({ count, shown }: { count: number; shown: boolean }) {
  return (
    <span aria-hidden className="flex h-1 gap-[3px]">
      {Array.from({ length: Math.min(count, MAX_DOTS) }, (_, i) => (
        <span key={i} className={cx('size-1 rounded-full', shown ? 'bg-on-accent' : 'bg-accent')} />
      ))}
    </span>
  )
}

/** The arrow at one end of a row: the week, or the month, before or after. */
function Arrow({ side, label, onClick, tall }: { side: -1 | 1; label: string; onClick: () => void; tall?: boolean }) {
  const Icon = side < 0 ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      // A swipe starting on it isn't a swipe of the day's page.
      data-no-day-swipe=""
      className={cx(
        'flex w-7 shrink-0 items-center justify-center rounded-xl text-ink-2 transition hover:bg-surface hover:text-ink lg:w-10',
        tall ? 'h-16' : 'h-10',
      )}
    >
      <Icon size={22} />
    </button>
  )
}

/**
 * Room on each side of the month's days, as wide as the strip's arrows, so its days line up with the
 * week's. A swipe starting on it isn't a swipe of the day's page.
 */
const Gutter = () => <span aria-hidden data-no-day-swipe="" className="w-7 shrink-0 lg:w-10" />

/** The month's days, a row per week, laid out like the strip. */
function MonthDays({ month, day, today, onPick }: { month: MonthKey; day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  const firstDay = dayOfMonth(month, 1)
  const cells: (DayKey | undefined)[] = []
  for (let key = weekStart(firstDay); key < firstDay; key = shiftDay(key, 1)) cells.push(undefined)
  for (let key = firstDay; monthOf(key) === month; key = shiftDay(key, 1)) cells.push(key)
  while (cells.length % 7 !== 0) cells.push(undefined)
  const rows = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  const counts = useDayCounts(firstDay, dayOfMonth(month, 31))
  const week = weekStart(day)
  const weekEnd = shiftDay(week, 6)
  return (
    <div role="group" aria-label={`Calendário de ${monthLabel(month)}`} className="flex flex-col gap-1 py-1 lg:gap-2">
      {rows.map((row, r) => (
        <div key={r} className="flex gap-1 lg:gap-2">
          {row.map((key, i) =>
            key ? (
              <DayCell
                key={key}
                day={key}
                shown={key === day}
                today={today}
                count={counts?.get(key) ?? 0}
                inWeek={key >= week && key <= weekEnd}
                onPick={onPick}
              />
            ) : (
              <span key={`empty-${i}`} aria-hidden className="h-16 min-w-0 flex-1" />
            ),
          )}
        </div>
      ))}
    </div>
  )
}

/**
 * The week strip and the month's drawer under it. While the drawer is open (or being pulled) the strip
 * comes above the screen's bars and the rest of the screen darkens behind it, as much as the drawer is
 * open.
 */
function MonthDrawer({
  day,
  today,
  week,
  onPick,
  children,
}: {
  day: DayKey
  today: DayKey
  week: DayKey
  onPick: (day: DayKey) => void
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  // Pulled or open: the strip comes over the screen's bars and the dark goes behind it.
  const [raised, setRaised] = useState(false)
  // The month opens on the week looked at: the day's month, or the month of a week looked at elsewhere.
  const own = week === weekStart(day) ? monthOf(day) : monthOf(shiftDay(week, 3))
  // The month looked at while open, for the month it was turned from.
  const [monthView, setMonthView] = useState<{ from: MonthKey; month: MonthKey }>()
  const month = monthView?.from === own ? monthView.month : own
  const turnMonth = (side: -1 | 1) => setMonthView({ from: own, month: shiftMonth(month, side) })

  const sheet = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const scrim = useRef<HTMLDivElement>(null)
  /** How open the drawer is now, 0 to 1. */
  const progress = useRef(0)
  /** Open or closed, as last settled (for the buzz only when it changes). */
  const isOpen = useRef(false)

  /** Puts the drawer (and the dark behind it) at `p` open; `ms` animates it there. */
  const place = useCallback((p: number, ms = 0) => {
    progress.current = p
    const height = inner.current?.offsetHeight ?? 0
    const transition = (property: string) => (ms > 0 ? `${property} ${ms}ms ${EASE_OUT}` : 'none')
    if (sheet.current) {
      sheet.current.style.transition = transition('height')
      sheet.current.style.height = `${p * height}px`
    }
    if (scrim.current) {
      scrim.current.style.transition = transition('opacity')
      scrim.current.style.opacity = String(p)
    }
  }, [])

  /** Opens (1) or closes (0) the drawer the rest of the way. */
  const settle = useCallback(
    (to: 0 | 1) => {
      const ms = reducedMotion() ? 0 : DRAWER_MS
      setRaised(true)
      place(to, ms)
      if ((to === 1) !== isOpen.current) feedback('swipe')
      isOpen.current = to === 1
      setOpen(to === 1)
      if (to === 0) {
        setMonthView(undefined)
        window.setTimeout(() => progress.current === 0 && setRaised(false), ms)
      }
    },
    [place],
  )

  const pickInMonth = useCallback(
    (picked: DayKey) => {
      onPick(picked)
      settle(0)
    },
    [onPick, settle],
  )
  const drawMonth = useCallback(
    (key: MonthKey) => <MonthDays month={key} day={day} today={today} onPick={pickInMonth} />,
    [day, today, pickInMonth],
  )

  // A month with more or fewer weeks: the open drawer takes its new height.
  useLayoutEffect(() => {
    if (open && progress.current === 1) place(1, reducedMotion() ? 0 : 180)
  }, [month, open, place])

  // Escape (and the phone's back, through it) closes the open drawer.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') settle(0)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, settle])

  // The handle: follows the finger down and up; a tap opens or closes.
  const drag = useRef<{ y: number; from: number; moved: boolean; samples: { t: number; y: number }[] }>(undefined)
  /** When a pull of the handle ended: the click the browser may send after it isn't a tap. */
  const pulledAt = useRef(0)

  return (
    <>
      {/* The screen behind the strip goes dark as the drawer opens; a tap on it closes the drawer. */}
      <div
        ref={scrim}
        aria-hidden
        data-no-day-swipe=""
        onClick={() => settle(0)}
        style={{ opacity: 0 }}
        className={cx(
          'fixed inset-0 z-[44] bg-black/60 light:bg-black/30',
          open ? 'pointer-events-auto' : 'pointer-events-none',
          !raised && 'hidden',
        )}
      />
      <div aria-hidden className={cx('pointer-events-none fixed inset-x-0 top-0 h-[env(safe-area-inset-top)] bg-plane', raised ? 'z-[45]' : 'z-20')} />
      <nav
        aria-label="Semana"
        data-closes-on-back={open ? '' : undefined}
        className={cx('sticky top-[env(safe-area-inset-top)] -mx-4 -mt-2 mb-2 bg-plane px-4 pt-2 lg:-mx-10 lg:px-10', raised ? 'z-[45]' : 'z-20')}
      >
        {children}
        {/* Where the handle sits while the drawer is closed: the drawer hangs from here, over the page. */}
        <div className="h-5" data-no-day-swipe="" />
        <div className="absolute inset-x-0 top-[calc(100%-1.25rem)] bg-plane px-4 lg:px-10">
          <div ref={sheet} style={{ height: 0 }} className="flex flex-col justify-end overflow-hidden">
            <div ref={inner} inert={!open} className="pt-1">
              <div className="flex gap-1 lg:gap-2" data-no-day-swipe="">
                <Arrow side={-1} label="Mês anterior" onClick={() => turnMonth(-1)} />
                <p aria-live="polite" className="flex h-10 min-w-0 flex-1 items-center justify-center font-display text-base font-semibold">
                  <span className="first-letter:uppercase">{monthLabel(month)}</span>
                </p>
                <Arrow side={1} label="Próximo mês" onClick={() => turnMonth(1)} />
              </div>
              <div className="flex gap-1 lg:gap-2">
                <Gutter />
                <div className="-my-1 min-w-0 flex-1 overflow-hidden py-1">
                  <SwipePager
                    value={month}
                    neighbor={shiftMonth}
                    compare={byKey}
                    onChange={(key) => setMonthView({ from: own, month: key })}
                    bleed={false}
                  >
                    {drawMonth}
                  </SwipePager>
                </div>
                <Gutter />
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label={open ? 'Fechar o mês' : 'Abrir o mês'}
            aria-expanded={open}
            title={open ? 'Fechar o mês' : 'Abrir o mês'}
            data-no-day-swipe=""
            onPointerDown={(event) => {
              drag.current = { y: event.clientY, from: progress.current, moved: false, samples: [] }
              event.currentTarget.setPointerCapture?.(event.pointerId)
            }}
            onPointerMove={(event) => {
              const now = drag.current
              if (!now) return
              const dy = event.clientY - now.y
              if (!now.moved && Math.abs(dy) < 4) return
              if (!now.moved) {
                now.moved = true
                setRaised(true)
              }
              const height = inner.current?.offsetHeight || 1
              place(Math.min(1, Math.max(0, now.from + dy / height)))
              now.samples.push({ t: event.timeStamp, y: event.clientY })
              if (now.samples.length > 8) now.samples.shift()
            }}
            onPointerUp={(event) => {
              const now = drag.current
              drag.current = undefined
              if (!now?.moved) return
              pulledAt.current = event.timeStamp
              const recent = now.samples.filter((sample) => event.timeStamp - sample.t <= 100)
              const first = recent[0]
              const last = recent[recent.length - 1]
              const velocity = recent.length > 1 ? (last.y - first.y) / Math.max(1, last.t - first.t) : 0
              settle(drawerTarget(progress.current, velocity))
            }}
            onPointerCancel={() => {
              const now = drag.current
              drag.current = undefined
              if (now?.moved) settle(drawerTarget(progress.current, 0))
            }}
            onClick={(event) => {
              // The tap the end of a pull makes isn't another toggle.
              if (event.timeStamp - pulledAt.current < 400) return
              settle(open ? 0 : 1)
            }}
            className="group flex h-5 w-full touch-none items-center justify-center"
          >
            <span className={cx('h-1 w-10 rounded-full transition group-hover:bg-ink-2', open ? 'bg-accent' : 'bg-line')} />
          </button>
        </div>
      </nav>
    </>
  )
}
