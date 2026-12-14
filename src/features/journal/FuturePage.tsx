import { CalendarRange, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Page, SkeletonLines } from '../../components/ui'
import { useMonthLists, useMonths } from '../../db/hooks'
import type { Entry, MonthKey } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { monthLabel, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { Bullets } from './Bullets'
import { SummaryItem, summaryLines } from './DaySummary'
import { futureMonths } from './logic'
import { NoteLink } from './NoteLink'
import { QuickAdd } from './QuickAdd'

/**
 * The months ahead, read straight from those months: each month's own list first, then the bullets
 * already written on its days, in date order. Nothing is kept apart here: what's added under a month
 * goes on that month's list, and the month's name opens its page.
 */
export default function FuturePage() {
  const today = useToday()
  const months = futureMonths(monthOf(today))
  const lists = useMonthLists(months[0], months.at(-1)!)
  const days = useMonths('daily', months[0], months.at(-1)!)

  return (
    <Page title="Futuro" subtitle="Os próximos 12 meses" icon={CalendarRange} tone="future">
      <article className="paper" aria-label="Os próximos 12 meses">
        {months.map((month, index) => (
          <FutureMonth
            key={month}
            month={month}
            first={index === 0}
            list={lists?.filter((e) => e.month === month)}
            dated={days?.filter((e) => e.date && monthOf(e.date) === month)}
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
  const days = dated && summaryLines(dated).sort((a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '').localeCompare(b.time ?? ''))
  return (
    <section aria-label={monthLabel(month)} className={first ? undefined : 'mt-(--g)'}>
      <h2 className="g-line">
        <Link
          to={`/mes?mes=${month}`}
          className="inline-flex items-center gap-1 rounded-md font-semibold first-letter:uppercase hover:bg-surface-2"
        >
          <span className="first-letter:uppercase">{monthLabel(month)}</span>
          <ChevronRight size={16} className="text-muted" aria-hidden />
        </Link>
      </h2>
      <Bullets page={page} entries={list} empty="" />
      {!days ? (
        <SkeletonLines lines={1} />
      ) : (
        days.length > 0 && (
          <ul aria-label={`Com data em ${monthLabel(month)}`}>
            {days.map((entry) => (
              <li key={entry.id} className="flex items-start">
                <Link to={`/?dia=${entry.date}`} className="g-line flex min-w-0 flex-1 items-center gap-2 rounded-md hover:bg-surface-2">
                  <span className="w-(--g) shrink-0 text-center text-sm font-medium tabular-nums text-ink-2">{formatDay(entry.date!, 'dd')}</span>
                  <SummaryItem entry={entry} />
                </Link>
                {entry.note && <NoteLink note={entry.note} />}
              </li>
            ))}
          </ul>
        )
      )}
      <QuickAdd page={page} placeholder="Para este mês…" />
    </section>
  )
}
