import { useLiveQuery } from 'dexie-react-hooks'
import { usePage } from '../../db/hooks'
import { db } from '../../db/schema'
import type { Collection, Entry } from '../../db/types'
import { Bullets } from '../journal/Bullets'
import { Backlinks } from './Backlinks'
import { TrackerGrid } from './TrackerGrid'

/** What is on a collection's page: a tracker's grid, its bullets, and where else it shows up. */
export function CollectionLines({
  id,
  collection,
  entries,
  line,
  lineStays,
}: {
  id: string
  collection: Collection | undefined
  entries: Entry[] | undefined
  /** The bullet it is opened at from the search (see Bullets). */
  line?: string
  lineStays?: boolean
}) {
  return (
    <>
      {collection?.kind === 'tracker' && <TrackerGrid collection={collection} />}
      <Bullets
        page={{ log: 'collection', collection: id }}
        entries={entries}
        empty=""
        adder={{ placeholder: collection?.hint ?? 'Escreva aqui…' }}
        hideDone={!!collection?.hideDone}
        line={line}
        lineStays={lineStays}
      />
      <Backlinks id={id} />
    </>
  )
}

/** A collection on a sheet of its own, as the search shows it beside its results. */
export function CollectionPaper({ id, line, lineStays }: { id: string; line?: string; lineStays?: boolean }) {
  const collection = useLiveQuery(() => db.collections.get(id), [id])
  const entries = usePage({ log: 'collection', collection: id })
  return (
    <article className="paper flex-1" aria-label={collection?.title ?? 'Coleção'}>
      <CollectionLines id={id} collection={collection} entries={collection && entries} line={line} lineStays={lineStays} />
    </article>
  )
}
