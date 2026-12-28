import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Page, SkeletonLines } from '../../components/ui'
import { useDaysAhead, useMonthLists } from '../../db/hooks'
import type { Entry, MonthKey } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { dayOfMonth, monthLabel, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { Bullets } from './Bullets'
import { SummaryItem, summaryLines } from './DaySummary'
import { futureLogMonths, showsInFuture } from './logic'

/**
 * This month and the months ahead, read straight from those months: each month's own list first, then
 * the bullets of its days after today, in date order, the repeating ones on every day they fall on. Nothing is kept apart here: what's added under a month
 * goes on that month's list. A link to a month (?mes=AAAA-MM, from the search) opens the log at it.
 */
export default function FuturePage() {
  const today = useToday()
  const months = futureLogMonths(monthOf(today))
  const lists = useMonthLists(months[0], months.at(-1)!)
  const days = useDaysAhead(today, dayOfMonth(months.at(-1)!, 31))
  const [params] = useSearchParams()
  const asked = params.get('mes')
  const ready = lists !== undefined && days !== undefined
  useEffect(() => {
    if (ready && asked) document.getElementById(`mes-${asked}`)?.scrollIntoView({ block: 'start' })
  }, [ready, asked])

  return (
    <Page title="Futuro" subtitle="Este mês e os próximos 12" tone="future">
      <article className="paper" aria-label="Este mês e os próximos 12">
        {months.map((month, index) => (
          <FutureMonth
            key={month}
            month={month}
            first={index === 0}
            list={lists?.filter((e) => e.month === month)}
            dated={days?.filter((e) => e.date && monthOf(e.date) === month && showsInFuture(e, today))}
          />
        ))}
      </article>
    </Page>
  )
}

function FutureMonth({
  month,
  first,
  list,
  dated,
}: {
  month: MonthKey
  first: boolean
  list: Entry[] | undefined
  dated: Entry[] | undefined
}) {
  const page = { log: 'monthly', month } as const
  // A bullet left out of the calendar (Ajustes of the bullet) is left out too (showsInFuture), its own page keeps it.
  const days = dated && summaryLines(dated).sort((a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '').localeCompare(b.time ?? ''))
  return (
    <section aria-label={monthLabel(month)} className={first ? undefined : 'mt-(--g)'}>
      <h2 id={`mes-${month}`} className="g-line scroll-mt-2 lg:scroll-mt-[calc(var(--page-head,6rem)+0.5rem)] font-display font-semibold first-letter:uppercase">
        {monthLabel(month)}
      </h2>
      <Bullets page={page} entries={list} empty="" adder={{ placeholder: 'Para este mês…' }} />
      {!days ? (
        <SkeletonLines lines={1} />
      ) : (
        days.length > 0 && (
          <ul aria-label={`Com data em ${monthLabel(month)}`}>
            {days.map((entry) => (
              <li key={entry.id} className="flex items-start">
                <Link to={`/?dia=${entry.date}`} className="g-line flex min-w-0 flex-1 items-center gap-2 rounded-md hover:bg-surface-2">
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
