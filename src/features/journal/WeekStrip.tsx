import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { cx } from '../../components/ui'
import { useDayCounts } from '../../db/hooks'
import { formatDay, parseDay, shiftDay, weekStart, type DayKey } from '../../lib/dates'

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
 * On the computer, an arrow at each end turns to the same weekday of the week before or after.
 */
export function WeekStrip({ day, today, onPick }: { day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  const first = weekStart(day)
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(first, i))
  const counts = useDayCounts(days[0], days[6])
  const row = useWeekSlide(first)
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-20 h-[env(safe-area-inset-top)] bg-plane" />
      <nav
      aria-label="Semana"
      className={cx(
        'sticky top-[env(safe-area-inset-top)] z-20 -mx-4 -mt-2 mb-2 flex gap-1 bg-plane px-4 py-2 lg:-mx-10 lg:gap-2 lg:px-10',
      )}
    >
      <WeekArrow side={-1} onClick={() => onPick(shiftDay(day, -7))} />
      {/* Clipped, so a week sliding in doesn't show past the strip's ends. */}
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
                  <span aria-hidden className="flex h-1 gap-[3px]">
                    {Array.from({ length: Math.min(count, MAX_DOTS) }, (_, i) => (
                      <span key={i} className={cx('size-1 rounded-full', shown ? 'bg-on-accent' : 'bg-accent')} />
                    ))}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <WeekArrow side={1} onClick={() => onPick(shiftDay(day, 7))} />
    </nav>
    </>
  )
}

/** The computer's arrow at one end of the week strip (the phone swipes the days instead). */
function WeekArrow({ side, onClick }: { side: -1 | 1; onClick: () => void }) {
  const Icon = side < 0 ? ChevronLeft : ChevronRight
  const label = side < 0 ? 'Semana anterior' : 'Próxima semana'
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="hidden h-16 w-10 shrink-0 items-center justify-center rounded-xl text-ink-2 transition hover:bg-surface hover:text-ink lg:flex"
    >
      <Icon size={22} />
    </button>
  )
}
