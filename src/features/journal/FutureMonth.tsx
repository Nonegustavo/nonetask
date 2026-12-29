import { Link } from 'react-router'
import { SkeletonLines, cx } from '../../components/ui'
import { useDaysAhead, useMonthLists } from '../../db/hooks'
import type { Entry, MonthKey } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { dayOfMonth, monthLabel, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { useWithSearch } from '../search/way'
import { Bullets } from './Bullets'
import { SummaryItem, summaryLines } from './DaySummary'
import { showsInFuture } from './logic'

/**
 * A month of Futuro: its name and its own list, then the bullets of its days after today, in date order. With
 * `columns`, on the computer those go beside the list instead of under it: the name and the list in the first
 * column, what has a day in the second, starting on the line of the month's name.
 */
export function FutureMonth({
  month,
  first,
  list,
  days,
  line,
  lineStays,
  columns,
}: {
  month: MonthKey
  first: boolean
  list: Entry[] | undefined
  /** The bullets of the days ahead (of this month and of the others). */
  days: Entry[] | undefined
  /** The bullet of the list it is opened at from the search (see Bullets). */
  line?: string
  lineStays?: boolean
  columns?: boolean
}) {
  const page = { log: 'monthly', month } as const
  const today = useToday()
  const withSearch = useWithSearch()
  // A bullet left out of the calendar (Ajustes of the bullet) is left out too (showsInFuture), its own page keeps it.
  const dated =
    days &&
    summaryLines(days.filter((e) => e.date && monthOf(e.date) === month && showsInFuture(e, today))).sort(
      (a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '').localeCompare(b.time ?? ''),
    )
  return (
    <section aria-label={monthLabel(month)} className={cx(!first && 'mt-(--g)', columns && 'lg:g-cols')}>
      <div className={cx('min-w-0', columns && 'lg:pr-[calc(var(--g)*2)]')}>
        <h2 id={`mes-${month}`} className="g-line scroll-mt-2 lg:scroll-mt-[calc(var(--page-head,6rem)+0.5rem)] font-display font-semibold first-letter:uppercase">
          {monthLabel(month)}
        </h2>
        <Bullets page={page} entries={list} empty="" adder={{ placeholder: 'Para este mês…' }} line={line} lineStays={lineStays} />
      </div>
      {!dated ? (
        <SkeletonLines lines={1} />
      ) : (
        dated.length > 0 && (
          <ul aria-label={`Com data em ${monthLabel(month)}`}>
            {dated.map((entry) => (
              <li key={entry.id} className="flex items-start">
                <Link to={withSearch(`/?dia=${entry.date}`)} className="g-line flex min-w-0 flex-1 items-center gap-2 rounded-md hover:bg-surface-2">
                  <span className="w-(--g) shrink-0 text-center font-display text-sm font-medium tabular-nums text-ink-2">{formatDay(entry.date!, 'dd')}</span>
                  <SummaryItem entry={entry} />
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  )
}

/** One month of Futuro on a sheet of its own, as the search shows it beside its results. */
export function FutureMonthPaper({ month, line, lineStays }: { month: MonthKey; line?: string; lineStays?: boolean }) {
  const today = useToday()
  const list = useMonthLists(month, month)
  const days = useDaysAhead(today, dayOfMonth(month, 31))
  return (
    <article className="paper flex-1" aria-label={monthLabel(month)}>
      <FutureMonth month={month} first list={list} days={days} line={line} lineStays={lineStays} />
    </article>
  )
}
