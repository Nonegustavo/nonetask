import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Entry } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { monthLabel } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { pageAddress } from '../journal/address'
import { LineText } from '../journal/Bullets'
import { pageOf } from '../journal/logic'
import { MarkText } from '../journal/MarkControls'
import { entryMarks } from '../journal/marks'
import { Sign, signShape } from '../journal/Sign'
import { useWithSearch } from '../search/way'

/** The bullets of other pages that point to this collection (attached to them), the newest page first. */
export function pointingTo(entries: Entry[], id: string): Entry[] {
  const day = (e: Entry) => e.date ?? e.month ?? ''
  return entries
    .filter((e) => !e.deleted && e.collection !== id && e.attach?.some((a) => a.kind === 'collection' && a.id === id))
    .sort((a, b) => day(b).localeCompare(day(a)) || a.order - b.order)
}

/**
 * The collection's index, made by itself: where else it shows up. Each bullet that has the collection
 * attached is listed with its page, and a tap opens that page at it.
 */
export function Backlinks({ id }: { id: string }) {
  const today = useToday()
  const withSearch = useWithSearch()
  const data = useLiveQuery(
    async () => ({
      rows: pointingTo(await db.entries.filter((e) => !!e.attach?.length).toArray(), id),
      titles: new Map((await db.collections.toArray()).map((c) => [c.id, c.title])),
    }),
    [id],
  )
  if (!data || data.rows.length === 0) return null
  return (
    <section aria-label="Aparece em" className="mt-(--g)">
      <h2 className="g-line pl-(--g) text-sm font-medium text-ink-2">Aparece em</h2>
      <ul>
        {data.rows.map((entry) => {
          const closed = entry.status !== 'open'
          return (
            <li key={entry.id}>
              <Link to={withSearch(pageAddress(pageOf(entry), today, entry.id))} className="block rounded-md hover:bg-surface-2">
                {/* As its page draws it: its signifiers, its sign and its text. */}
                <span className="flex items-start">
                  <span className="g-cell flex items-center justify-center font-semibold text-accent-ink">
                    <MarkText marks={entryMarks(entry)} />
                  </span>
                  <span className={cx('shrink-0', closed ? 'text-muted' : entry.type === 'note' ? 'text-ink-2' : 'text-accent-ink')}>
                    <Sign shape={signShape(entry.type, entry.status)} />
                  </span>
                  <span className={cx('g-line line-clamp-2 min-w-0 flex-1', closed && 'text-muted')}>
                    <LineText entry={entry} struck={entry.status === 'cancelled'} />
                  </span>
                </span>
                <span className="block pb-1 pl-[calc(var(--g)*2)] text-xs text-muted">{placeName(entry, today, data.titles)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The page a bullet is on, in words. */
function placeName({ log, date, month, collection }: Entry, today: string, titles: Map<string, string>): string {
  if (log === 'daily') return date === today ? 'Hoje' : formatDay(date ?? today, "EEE, d 'de' MMMM 'de' yyyy")
  if (log !== 'collection') return `Mês · ${monthLabel(month ?? '')}`
  const title = titles.get(collection ?? '')
  return title ? `Coleção · ${title}` : 'Coleção'
}
