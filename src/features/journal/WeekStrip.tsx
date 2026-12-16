import { cx } from '../../components/ui'
import { useDayCounts } from '../../db/hooks'
import { formatDay, shiftDay, weekStart, type DayKey } from '../../lib/dates'

/** No more dots than this under a day: past it, the day is just full. */
const MAX_DOTS = 5

/**
 * The week of the day shown, at the top of the day's page: each day with its number and a little dot
 * for each bullet on it (up to five). The day shown is on the orange; tapping another day turns to it.
 */
export function WeekStrip({ day, today, onPick }: { day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  const first = weekStart(day)
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(first, i))
  const counts = useDayCounts(days[0], days[6])
  return (
    <nav aria-label="Semana" className="mb-4 flex gap-1 lg:gap-2">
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
                {formatDay(key, 'EEE')}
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
    </nav>
  )
}
