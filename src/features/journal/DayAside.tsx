import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { AppIcon } from '../../components/AppIcon'
import { BlockLabel, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { formatDay, shiftDay, weekStart, type DayKey } from '../../lib/dates'
import { holidayOn, holidaySettings } from '../../lib/holidays'
import type { MonthKey } from '../../db/types'
import { dayOfMonth, monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { useLinked } from '../linked/LinkedLines'
import { openDailyNote } from './NoteLink'

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

/**
 * The month of the day shown, beside the page on the computer: its week in a light orange, the day on
 * the orange, the holidays in blue. The arrows look at other months; a day turns the page to it.
 */
export function MonthBlock({ day, today, onPick }: { day: DayKey; today: DayKey; onPick: (day: DayKey) => void }) {
  // The month looked at, for the month it was turned from: a page in another month brings its own back.
  const [view, setView] = useState<{ from: MonthKey; month: MonthKey }>()
  const own = monthOf(day)
  const month = view?.from === own ? view.month : own
  const turn = (by: number) => setView({ from: own, month: shiftMonth(month, by) })
  const holidays = holidaySettings(useSettings().holidays)
  const week = weekStart(day)
  const weekEnd = shiftDay(week, 6)
  const first = dayOfMonth(month, 1)
  const cells: (DayKey | undefined)[] = []
  for (let key = weekStart(first); key < first; key = shiftDay(key, 1)) cells.push(undefined)
  for (let key = first; monthOf(key) === month; key = shiftDay(key, 1)) cells.push(key)
  while (cells.length % 7 !== 0) cells.push(undefined)

  return (
    <section aria-label="Calendário do mês" className="rounded-xl bg-surface p-5">
      <div className="flex h-6 items-center justify-between">
        <BlockLabel as="h2">{monthLabel(month).replace(/ de \d+$/, '')}</BlockLabel>
        <span className="flex items-center gap-1 text-ink-2">
          {month.slice(0, 4) !== today.slice(0, 4) && <span className="mr-1 font-display text-xs tabular-nums">{month.slice(0, 4)}</span>}
          <button type="button" aria-label="Mês anterior" onClick={() => turn(-1)} className="flex size-6 items-center justify-center rounded-md hover:bg-surface-2 hover:text-ink">
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label="Próximo mês" onClick={() => turn(1)} className="flex size-6 items-center justify-center rounded-md hover:bg-surface-2 hover:text-ink">
            <ChevronRight size={16} />
          </button>
        </span>
      </div>
      <div className="mt-2.5 grid grid-cols-7 gap-y-0.5">
        {WEEKDAYS.map((label, i) => (
          <span key={i} aria-hidden className="text-center text-xs text-ink-2">
            {label}
          </span>
        ))}
        {cells.map((key, i) => {
          if (!key) return <span key={`empty-${i}`} />
          const shown = key === day
          const holiday = holidayOn(key, holidays)
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(key)}
              aria-current={shown ? 'date' : undefined}
              aria-label={`${formatDay(key, "EEEE, d 'de' MMMM")}${holiday ? `, feriado: ${holiday.name}` : ''}`}
              title={holiday?.name}
              className={cx(
                'flex h-8 items-center justify-center rounded-lg font-display text-sm tabular-nums transition',
                shown
                  ? 'bg-accent font-bold text-on-accent'
                  : cx(
                      'font-medium hover:bg-surface-2',
                      key >= week && key <= weekEnd && 'bg-accent/10',
                      key === today ? 'text-accent-ink ring-1 ring-accent/60 ring-inset' : holiday ? 'text-app-note' : 'text-ink',
                    ),
              )}
            >
              {Number(key.slice(8))}
            </button>
          )
        })}
      </div>
    </section>
  )
}

/**
 * What the other apps bring for the day, beside the page on the computer: the workouts and habits of
 * NoneFit, the bills of NoneCash, and the day's note in NoneNote. The page has them as bullets too,
 * to check off; this is the list at a glance.
 */
export function OthersBlock({ day, today }: { day: DayKey; today: DayKey }) {
  const items = useLinked(day, today) ?? []
  return (
    <section aria-label="Dos outros apps" className="rounded-xl bg-surface p-5">
      <BlockLabel as="h2" className="h-6">
        Dos outros apps
      </BlockLabel>
      <ul className="mt-1.5">
        {items.map((item) => {
          const closed = item.state === 'done' || item.state === 'skipped' || item.state === 'missed'
          return (
            <li key={item.key} className="flex h-9 items-center gap-2.5 text-sm">
              <AppIcon app={item.source === 'bill' ? 'cash' : 'fit'} size={18} />
              <span className={cx('min-w-0 flex-1 truncate', closed && 'text-muted', item.state === 'skipped' && 'line-through')}>{item.text}</span>
              <span className={cx('shrink-0 tabular-nums', item.state === 'late' ? 'font-medium text-critical' : 'text-ink-2')}>
                {item.state === 'late' ? 'atrasada' : item.state === 'done' ? (item.source === 'bill' ? 'paga' : 'feito') : (item.time ?? item.detail)}
              </span>
            </li>
          )
        })}
        <li className="flex h-9 items-center gap-2.5 text-sm">
          <AppIcon app="note" size={18} />
          <span className="min-w-0 flex-1 truncate">Nota do dia</span>
          <button
            type="button"
            onClick={() => openDailyNote(day)}
            aria-label="Abrir a nota do dia no NoneNote"
            className="shrink-0 rounded-md px-1 text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            abrir
          </button>
        </li>
      </ul>
    </section>
  )
}
