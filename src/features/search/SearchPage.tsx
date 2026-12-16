import { useLiveQuery } from 'dexie-react-hooks'
import { useDeferredValue, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Card, Page, Segmented, TextInput, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Entry } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { monthLabel } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { LineText } from '../journal/Bullets'
import { MarkText } from '../journal/MarkControls'
import { entryMarks } from '../journal/marks'
import { Sign, signShape } from '../journal/Sign'
import { hitLink, search, type SearchFilter, type SearchHit } from './search'

const FILTERS: { value: SearchFilter; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'open', label: 'Abertas' },
]

/** Every page at once: the bullets and reflections that have the words typed. */
export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [filter, setFilter] = useState<SearchFilter>('all')
  const typed = useDeferredValue(query)
  const today = useToday()
  const data = useLiveQuery(async () => ({ entries: await db.entries.toArray(), reflections: await db.reflections.toArray() }), [])
  const hits = data && typed.trim() ? search(data.entries, data.reflections, typed, filter) : []

  const change = (text: string) => {
    setQuery(text)
    // The words stay in the address, so going back to the search finds them again.
    setParams(text ? { q: text } : {}, { replace: true })
  }

  return (
    <Page title="Busca" back={{ to: '/', label: 'Hoje' }}>
      <div className="space-y-3">
        <TextInput
          type="search"
          autoFocus
          enterKeyHint="search"
          placeholder="Procurar em todas as páginas"
          aria-label="Procurar"
          value={query}
          onChange={(event) => change(event.target.value)}
        />
        <Segmented label="Mostrar" value={filter} options={FILTERS} onChange={setFilter} />
        {typed.trim() && data && (
          <Card>
            {hits.length === 0 ? (
              <p className="text-sm text-ink-2">Nada encontrado.</p>
            ) : (
              <ul className="divide-y divide-line">
                {hits.map((hit) => (
                  <li key={`${hit.kind}:${hit.kind === 'entry' ? hit.entry.id : hit.reflection.id}`}>
                    <Link to={hitLink(hit, today)} className="block py-2.5">
                      <Hit hit={hit} />
                      <span className="mt-0.5 block text-xs text-muted">{where(hit, today)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {hits.length === 100 && <p className="mt-2 text-xs text-muted">Mostrando os 100 mais recentes.</p>}
          </Card>
        )}
      </div>
    </Page>
  )
}

function Hit({ hit }: { hit: SearchHit }) {
  if (hit.kind === 'entry') return <EntryHit entry={hit.entry} />
  return <span className={cx('line-clamp-2 text-ink')}>{hit.reflection.text}</span>
}

/** A bullet found, as its page draws it: its signifiers, its sign (the same drawing) and its text. */
function EntryHit({ entry }: { entry: Entry }) {
  const closed = entry.status !== 'open'
  const marks = entryMarks(entry)
  return (
    <span className="flex items-start">
      <span className="flex h-(--g) w-(--g) shrink-0 items-center justify-center font-semibold text-accent-ink">
        <MarkText marks={marks} />
      </span>
      <span className={cx('shrink-0', closed ? 'text-muted' : entry.type === 'note' ? 'text-ink-2' : 'text-accent-ink')}>
        <Sign shape={signShape(entry.type, entry.status)} />
      </span>
      <span className={cx('g-line line-clamp-2 min-w-0 flex-1', closed && 'text-muted')}>
        <LineText entry={entry} struck={entry.status === 'cancelled'} />
      </span>
    </span>
  )
}

/** The page a hit is on, in words. */
function where(hit: SearchHit, today: string): string {
  if (hit.kind === 'reflection') {
    const { date, month } = hit.reflection
    return date ? `Reflexão · ${date === today ? 'hoje' : formatDay(date, "d 'de' MMMM 'de' yyyy")}` : `Reflexão · ${monthLabel(month ?? '')}`
  }
  const { log, date, month } = hit.entry
  if (log === 'future') return `Registro futuro · ${monthLabel(month ?? '')}`
  if (log === 'monthly') return `Mês · ${monthLabel(month ?? '')}`
  if (log === 'collection') return 'Coleção'
  return date === today ? 'Hoje' : formatDay(date ?? today, "EEE, d 'de' MMMM 'de' yyyy")
}
