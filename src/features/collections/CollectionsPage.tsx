import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { IconButton, Page, SkeletonLines, TextInput } from '../../components/ui'
import { db } from '../../db/schema'
import { createCollection, indexOrder, openCounts } from './store'

/**
 * The index of the collections: pages about one subject (a project, a reading list), as the Bullet
 * Journal keeps them, apart from the days and the months. Each one with its open tasks; a new one is
 * named at the bottom and opens right away.
 */
export default function CollectionsPage() {
  const navigate = useNavigate()
  const collections = useLiveQuery(async () => indexOrder(await db.collections.toArray()), [])
  const counts = useLiveQuery(async () => openCounts(await db.entries.where('log').equals('collection').toArray()), [])
  const [title, setTitle] = useState('')

  const add = async () => {
    if (!title.trim()) return
    const row = await createCollection(title)
    setTitle('')
    navigate(`/colecoes/${row.id}`)
  }

  return (
    <Page title="Coleções" subtitle="Páginas por assunto">
      <article className="paper" aria-label="Índice das coleções">
        {!collections ? (
          <SkeletonLines lines={3} />
        ) : (
          collections.length > 0 && (
            <ul aria-label="Coleções">
              {collections.map((collection) => {
                const open = counts?.get(collection.id) ?? 0
                return (
                  <li key={collection.id}>
                    <Link to={`/colecoes/${collection.id}`} className="g-line flex min-w-0 items-center gap-2 rounded-md hover:bg-surface-2">
                      <span className="min-w-0 flex-1 truncate font-display font-semibold">{collection.title}</span>
                      {open > 0 && (
                        <span className="shrink-0 text-sm text-ink-2 tabular-nums">
                          {open} {open === 1 ? 'aberta' : 'abertas'}
                        </span>
                      )}
                      <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )
        )}
        <form
          className="g-line flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void add()
          }}
        >
          <TextInput
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Nova coleção…"
            aria-label="Nome da nova coleção"
            enterKeyHint="done"
            className="min-w-0 flex-1"
          />
          <IconButton type="submit" label="Criar coleção" disabled={!title.trim()}>
            <Plus size={19} />
          </IconButton>
        </form>
        {collections?.length === 0 && (
          <p className="g-line text-sm text-ink-2">Uma coleção junta o que é de um assunto: um projeto, livros para ler, ideias de presente.</p>
        )}
      </article>
    </Page>
  )
}
