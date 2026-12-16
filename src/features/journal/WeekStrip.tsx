import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { cx } from '../../components/ui'
import { useDayCounts } from '../../db/hooks'
import type { MonthKey } from '../../db/types'
import { formatDay, parseDay, shiftDay, weekStart, type DayKey } from '../../lib/dates'
import { feedback } from '../../lib/haptics'
import { dayOfMonth, monthLabel, monthOf, shiftMonth } from '../../lib/months'

/** No more dots than this under a day: past it, the day is just full. */
const MAX_DOTS = 5

/** The weekdays in three letters, Sunday first, for the phone's narrow strip ("EEE" in Portuguese gives "segunda"). */
export const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const

/** How long a new week takes to slide into the strip. */
const WEEK_SLIDE_MS = 240

/**
 * A new week slides into the strip from its side (the next one from the right), instead of the
 * numbers just changing. Nothing moves for whoever asked the device for less motion.
 */
function useWeekSlide(first: DayKey) {
  const row = useRef<HTMLDivElement>(null)
  const before = useRef(first)
  useLayoutEffect(() => {
    const from = first > before.current ? 1 : first < before.current ? -1 : 0
    before.current = first
    if (!from || !row.current?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = row.current.animate(
      [
        { transform: `translateX(${from * 35}%)`, opacity: 0 },
        { transform: 'translateX(0)', opacity: 1 },
      ],
      { duration: WEEK_SLIDE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    )
    return () => animation.cancel()
  }, [first])
  return row
}

/**
 * The week of the day shown, at the top of the day's page: each day with its number and a little dot
 * for each bullet on it (up to five). The day shown is on the orange; tapping another day turns to it.
 * It stays at the top of the screen while the page scrolls under it, below the phone's status bar: a strip
 * of the background stays under the status bar, so the page doesn't show through it. (Not a piece hanging
 * above the week strip: that covered the screen's title, "Hoje" and the week, before any scrolling.)
 * An arrow at each end turns to the same weekday of the week before or after. Under it, a handle opens
 * the whole month (a tap, or pulling it down; pushing it up or another tap closes it): while it's open,
 * the arrows turn the month, and a day turns the page to it.
 */
export function WeekStrip({ day, today, onPick }: { day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  const first = weekStart(day)
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(first, i))
  const counts = useDayCounts(days[0], days[6])
  const row = useWeekSlide(first)
  const [open, setOpen] = useState(false)
  // The month looked at, for the month it was turned from: a page in another month brings its own back.
  const [view, setView] = useState<{ from: MonthKey; month: MonthKey }>()
  const own = monthOf(day)
  const month = view?.from === own ? view.month : own
  const toggle = (next: boolean) => {
    if (next === open) return
    feedback('swipe')
    setView(undefined)
    setOpen(next)
  }
  const turn = (side: -1 | 1) => (open ? setView({ from: own, month: shiftMonth(month, side) }) : onPick(shiftDay(day, side * 7)))
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-20 h-[env(safe-area-inset-top)] bg-plane" />
      <nav
        aria-label="Semana"
        className={cx('sticky top-[env(safe-area-inset-top)] z-20 -mx-4 -mt-2 mb-2 bg-plane px-4 pt-2 lg:-mx-10 lg:px-10')}
      >
        <div className="flex gap-1 lg:gap-2">
          <WeekArrow side={-1} open={open} onClick={() => turn(-1)} />
          {open ? (
            <p aria-live="polite" className="flex h-10 min-w-0 flex-1 items-center justify-center font-display text-base font-semibold">
              <span className="first-letter:uppercase">{monthLabel(month)}</span>
            </p>
          ) : (
            // Clipped, so a week sliding in doesn't show past the strip's ends.
            <div className="-my-1 min-w-0 flex-1 overflow-hidden py-1">
              <div ref={row} className="flex gap-1 lg:gap-2">
                {days.map((key) => {
                  const count = counts?.get(key) ?? 0
                  const shown = key === day
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onPick(key)}
                      aria-current={shown ? 'date' : undefined}
                      aria-label={`${formatDay(key, "EEEE, d 'de' MMMM")}${key === today ? ', hoje' : ''}${count ? `, ${count} ${count === 1 ? 'anotação' : 'anotações'}` : ''}`}
                      className={cx(
                        'flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl transition lg:flex-row lg:gap-2.5',
                        shown ? 'bg-accent text-on-accent' : 'bg-surface text-ink hover:bg-surface-2',
                      )}
                    >
                      <span
                        className={cx(
                          'font-display text-xl leading-none font-bold tabular-nums lg:text-[26px]',
                          !shown && key === today && 'text-accent-ink',
                        )}
                      >
                        {Number(key.slice(8))}
                      </span>
                      <span className="flex flex-col items-center gap-1 lg:items-start">
                        <span className={cx('text-[10px] leading-none font-semibold tracking-[0.06em] uppercase lg:text-xs', shown ? 'text-on-accent' : 'text-ink-2')}>
                          <span className="lg:hidden">{WEEKDAY_SHORT[parseDay(key).getDay()]}</span>
                          <span className="hidden lg:inline">{formatDay(key, 'EEE')}</span>
                        </span>
                        <Dots count={count} shown={shown} />
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <WeekArrow side={1} open={open} onClick={() => turn(1)} />
        </div>
        {open && <MonthGrid month={month} day={day} today={today} onPick={(key) => (onPick(key), toggle(false))} />}
        <Handle open={open} onToggle={toggle} />
      </nav>
    </>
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

/** The whole month, opened from the week strip: its week in a light orange, the day shown on the orange. */
function MonthGrid({ month, day, today, onPick }: { month: MonthKey; day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  const firstDay = dayOfMonth(month, 1)
  const cells: (DayKey | undefined)[] = []
  for (let key = weekStart(firstDay); key < firstDay; key = shiftDay(key, 1)) cells.push(undefined)
  for (let key = firstDay; monthOf(key) === month; key = shiftDay(key, 1)) cells.push(key)
  while (cells.length % 7 !== 0) cells.push(undefined)
  const counts = useDayCounts(firstDay, dayOfMonth(month, 31))
  const grid = useWeekSlide(firstDay)
  const week = weekStart(day)
  const weekEnd = shiftDay(week, 6)
  return (
    <div className="overflow-hidden lg:px-12">
      <div ref={grid} role="group" aria-label={`Calendário de ${monthLabel(month)}`} className="grid grid-cols-7 gap-1 pt-1 pb-1">
        {WEEKDAY_SHORT.map((label) => (
          <span key={label} aria-hidden className="text-center text-[10px] font-semibold tracking-[0.06em] text-ink-2 uppercase">
            {label}
          </span>
        ))}
        {cells.map((key, i) => {
          if (!key) return <span key={`empty-${i}`} />
          const shown = key === day
          const count = counts?.get(key) ?? 0
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(key)}
              aria-current={shown ? 'date' : undefined}
              aria-label={`${formatDay(key, "EEEE, d 'de' MMMM")}${key === today ? ', hoje' : ''}${count ? `, ${count} ${count === 1 ? 'anotação' : 'anotações'}` : ''}`}
              className={cx(
                'flex h-11 flex-col items-center justify-center gap-1 rounded-lg transition',
                shown
                  ? 'bg-accent text-on-accent'
                  : cx('hover:bg-surface-2', key >= week && key <= weekEnd ? 'bg-accent/10' : 'bg-surface', key === today && 'ring-1 ring-accent/60 ring-inset'),
              )}
            >
              <span className={cx('font-display text-base leading-none font-bold tabular-nums', !shown && key === today && 'text-accent-ink')}>
                {Number(key.slice(8))}
              </span>
              <Dots count={Math.min(count, 3)} shown={shown} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** How far a finger pulls the handle before the month opens or closes. */
const PULL = 24

/**
 * The handle under the week: a tap opens or closes the month, and so does pulling it down or pushing
 * it up.
 */
function Handle({ open, onToggle }: { open: boolean; onToggle: (open: boolean) => void }) {
  const drag = useRef<{ y: number; pulled: boolean }>(undefined)
  const pulled = useRef(false)
  return (
    <button
      type="button"
      aria-label={open ? 'Fechar o mês' : 'Abrir o mês'}
      aria-expanded={open}
      title={open ? 'Fechar o mês' : 'Abrir o mês'}
      onPointerDown={(event) => {
        drag.current = { y: event.clientY, pulled: false }
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }}
      onPointerMove={(event) => {
        const now = drag.current
        if (!now || now.pulled) return
        const dy = event.clientY - now.y
        if (dy > PULL || dy < -PULL) {
          now.pulled = true
          pulled.current = true
          onToggle(dy > 0)
        }
      }}
      onPointerUp={() => (drag.current = undefined)}
      onPointerCancel={() => (drag.current = undefined)}
      onClick={() => {
        // The tap the end of a pull makes isn't another toggle.
        if (pulled.current) return void (pulled.current = false)
        onToggle(!open)
      }}
      className="group flex h-5 w-full touch-none items-center justify-center"
    >
      <span className={cx('h-1 w-10 rounded-full transition group-hover:bg-ink-2', open ? 'bg-accent' : 'bg-line')} />
    </button>
  )
}

/** The arrow at one end of the week strip: the week before or after, or the month while it's open. */
function WeekArrow({ side, open, onClick }: { side: -1 | 1; open: boolean; onClick: () => void }) {
  const Icon = side < 0 ? ChevronLeft : ChevronRight
  const label = open ? (side < 0 ? 'Mês anterior' : 'Próximo mês') : side < 0 ? 'Semana anterior' : 'Próxima semana'
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cx(
        'flex w-7 shrink-0 items-center justify-center rounded-xl text-ink-2 transition hover:bg-surface hover:text-ink lg:w-10',
        open ? 'h-10' : 'h-16',
      )}
    >
      <Icon size={22} />
    </button>
  )
}
