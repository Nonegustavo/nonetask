import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { Page } from '../../components/ui'
import { useDaysAhead, useMonthLists } from '../../db/hooks'
import { dayOfMonth, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { SearchButton } from '../search/SearchButton'
import { useAskedLine, useSearchBack } from '../search/way'
import { FutureMonth } from './FutureMonth'
import { futureLogMonths } from './logic'

/**
 * This month and the months ahead, read straight from those months: each month's own list first, then
 * the bullets of its days after today, in date order, the repeating ones on every day they fall on. Nothing is kept apart here: what's added under a month
 * goes on that month's list. On the computer the sheet takes the window's width, in two columns: each month's name
 * and list at the left, what has a day at the right, beside its month. A link to a month (?mes=AAAA-MM, from the
 * search) opens the log at it, or at a bullet of its list (&linha=…).
 */
export default function FuturePage() {
  const today = useToday()
  const months = futureLogMonths(monthOf(today))
  const lists = useMonthLists(months[0], months.at(-1)!)
  const days = useDaysAhead(today, dayOfMonth(months.at(-1)!, 31))
  const [params] = useSearchParams()
  const asked = params.get('mes')
  const { line } = useAskedLine()
  const ready = lists !== undefined && days !== undefined
  // A bullet asked for brings the screen to itself (Bullets). Either way the screen is brought once: it doesn't
  // move by itself when that bullet is deleted.
  const atLine = !!line && !!lists?.some((e) => e.id === line)
  const reached = useRef<string>(undefined)
  useEffect(() => {
    if (!ready || !asked || reached.current === asked) return
    reached.current = asked
    if (!atLine) document.getElementById(`mes-${asked}`)?.scrollIntoView({ block: 'start' })
  }, [ready, asked, atLine])

  return (
    <Page title="Futuro" subtitle="Este mês e os próximos 12" tone="future" wide="full" back={useSearchBack()} actions={<SearchButton />}>
      <article className="paper" aria-label="Este mês e os próximos 12">
        {months.map((month, index) => (
          <FutureMonth
            key={month}
            month={month}
            first={index === 0}
            list={lists?.filter((e) => e.month === month)}
            days={days}
            // Once both are read: the days still to come in would push it from its place.
            line={ready ? line : undefined}
            columns
          />
        ))}
      </article>
    </Page>
  )
}
