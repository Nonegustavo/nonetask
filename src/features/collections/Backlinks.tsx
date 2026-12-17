import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { db } from '../../db/schema'
import type { Entry } from '../../db/types'
import { useToday } from '../../lib/useToday'
import { EntryHit, hitPlace } from '../search/HitParts'
import { hitLink } from '../search/search'

/** The bullets of other pages that point to this collection (attached to them), the newest page first. */
export function pointingTo(entries: Entry[], id: string): Entry[] {
  const day = (e: Entry) => e.date ?? e.month ?? ''
  return entries
    .filter((e) => !e.deleted && e.collection !== id && e.attach?.some((a) => a.kind === 'collection' && a.id === id))
    .sort((a, b) => day(b).localeCompare(day(a)) || a.order - b.order)
}

/**
 * The collection's index, made by itself: where else it shows up. Each bullet that has the collection
 * attached is listed with its page, and a tap goes there.
 */
export function Backlinks({ id }: { id: string }) {
  const today = useToday()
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
          const hit = { kind: 'entry' as const, entry, when: entry.date ?? entry.month ?? '' }
          return (
            <li key={entry.id}>
              <Link to={hitLink(hit, today)} className="block rounded-md hover:bg-surface-2">
                <EntryHit entry={entry} />
                <span className="block pb-1 pl-[calc(var(--g)*2)] text-xs text-muted">{hitPlace(hit, today, data.titles)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
