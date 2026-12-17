import { useLiveQuery } from 'dexie-react-hooks'
import { useDeferredValue, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Card, Page, Segmented, TextInput, cx } from '../../components/ui'
import { db } from '../../db/schema'
import { useToday } from '../../lib/useToday'
import { plainText } from '../journal/inline'
import { tagCounts } from '../journal/tags'
import { EntryHit, hitPlace } from './HitParts'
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
  const data = useLiveQuery(
    async () => ({
      entries: await db.entries.toArray(),
      reflections: await db.reflections.toArray(),
      titles: new Map((await db.collections.toArray()).map((c) => [c.id, c.title])),
    }),
    [],
  )
  const hits = data && typed.trim() ? search(data.entries, data.reflections, typed, filter) : []
  // The tags in use, to tap one instead of typing it.
  const tags = data && !typed.trim() ? tagCounts(data.entries.filter((e) => !e.deleted).map((e) => plainText(e.text))) : []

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
        {tags.length > 0 && (
          <Card>
            <h2 className="mb-2 text-sm font-medium text-ink-2">Tags</h2>
            <div className="flex flex-wrap gap-1.5">
              {tags.map(({ tag, count }) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => change(`#${tag}`)}
                  className="rounded-full bg-surface-2 px-3 py-1 text-sm text-accent-ink hover:bg-accent/15"
                >
                  #{tag} <span className="text-xs text-muted">{count}</span>
                </button>
              ))}
            </div>
          </Card>
        )}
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
                      <span className="mt-0.5 block text-xs text-muted">{hitPlace(hit, today, data.titles)}</span>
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
