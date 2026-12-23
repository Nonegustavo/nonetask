import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArchiveRestore, ArrowUpDown, Check, ChevronDown, ChevronUp, Paintbrush, Plus, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Button, IconButton, Page, Select, SkeletonLines, TextInput, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Collection } from '../../db/types'
import { useWide } from '../../lib/useWide'
import { DrawingSheet } from '../drawing/DrawingSheet'
import CollectionPage from './CollectionPage'
import { Cover } from './Cover'
import { CoverLibrary } from './CoverLibrary'
import { lastCollection, openingCollection } from './last'
import { archiveCollection, createCollection, indexOrder, moveCollection, openCounts, setCover } from './store'
import { BUILT_IN, modelOf, type CollectionModel } from './templates'

/**
 * The collections: pages about one subject (a project, a reading list), as the Bullet Journal keeps them. A list,
 * each one a button with its cover, its name and what is open in it. On the phone the list is a screen, and a
 * collection opens as another; on the computer the list stays at the left and the collection chosen is beside it.
 */
export default function CollectionsPage() {
  const { id } = useParams()
  const wide = useWide()
  const collections = useLiveQuery(async () => indexOrder(await db.collections.toArray()), [])
  const [organizing, setOrganizing] = useState(false)

  const actions = (
    <>
      <Link to="/lixeira" aria-label="Lixeira" title="Lixeira" className="flex size-10 items-center justify-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink">
        <Trash2 size={19} />
      </Link>
      {(collections?.length ?? 0) > 0 && (
        <Button size="sm" variant={organizing ? 'primary' : 'secondary'} onClick={() => setOrganizing(!organizing)} aria-pressed={organizing}>
          {organizing ? <Check size={16} /> : <ArrowUpDown size={16} />}
          {organizing ? 'Pronto' : 'Organizar'}
        </Button>
      )}
    </>
  )
  const list = <CollectionList all={collections} current={id} organizing={organizing} />

  if (!wide) {
    if (id) return <CollectionPage key={id} />
    return (
      <Page title="Coleções" subtitle="Páginas por assunto" actions={actions}>
        <article className="paper flex-1" aria-label="Índice das coleções">
          {list}
        </article>
      </Page>
    )
  }

  const opening = collections && openingCollection(collections, lastCollection())
  let page: ReactNode = null
  if (id) page = <CollectionPage key={id} />
  else if (opening) page = <Navigate to={`/colecoes/${opening}`} replace />
  else if (collections) page = <p className="px-10 py-24 text-center text-sm text-muted">Crie uma coleção ao lado, e ela abre aqui.</p>
  return (
    <div className="flex min-h-dvh">
      <section aria-label="Índice das coleções" className="sticky top-0 h-dvh w-[300px] shrink-0 overflow-y-auto border-r border-line px-5 pt-8 pb-8 xl:w-[340px]">
        <header className="mb-5 flex min-h-11 items-center justify-between gap-2">
          <h2 className="font-display text-xl leading-tight font-bold">Coleções</h2>
          <div className="flex shrink-0 items-center gap-1">{actions}</div>
        </header>
        {list}
      </section>
      <div className="min-w-0 flex-1">{page}</div>
    </div>
  )
}

/** The list itself, then where a new one is made, then the ones put away. "Organizar" moves them and puts them away. */
function CollectionList({ all, current, organizing }: { all: Collection[] | undefined; current?: string; organizing: boolean }) {
  const navigate = useNavigate()
  const counts = useLiveQuery(async () => openCounts(await db.entries.where('log').equals('collection').toArray()), [])
  const [title, setTitle] = useState('')
  // The model the new collection starts from: '' none, a built-in one's key, or a collection's id.
  const [model, setModel] = useState('')
  const [drawing, setDrawing] = useState<Collection>()

  const shown = all?.filter((c) => !c.archived)
  const archived = all?.filter((c) => c.archived) ?? []

  const own = all?.filter((c) => c.template) ?? []
  const modelNamed = async (key: string): Promise<CollectionModel | undefined> => {
    const builtIn = BUILT_IN.find((m) => m.key === key)
    if (builtIn) return builtIn
    const source = own.find((c) => c.id === key)
    return source && modelOf(source, await db.entries.where('collection').equals(source.id).toArray())
  }
  const titleOf = (key: string) => BUILT_IN.find((m) => m.key === key)?.title ?? own.find((c) => c.id === key)?.title ?? ''

  const pick = (key: string) => {
    // The name follows the model while it is the model's own (or empty).
    if (!title.trim() || title === titleOf(model)) setTitle(titleOf(key))
    setModel(key)
  }

  const add = async () => {
    if (!title.trim()) return
    const row = await createCollection(title, model ? await modelNamed(model) : undefined)
    setTitle('')
    setModel('')
    navigate(`/colecoes/${row.id}`)
  }

  /** One place earlier or later among the shown ones (archived ones keep their place at the end). */
  const step = (collection: Collection, by: -1 | 1) => {
    if (!all || !shown) return
    const at = shown.findIndex((c) => c.id === collection.id)
    const neighbour = shown[at + by]
    if (!neighbour) return
    void moveCollection(collection.id, all.findIndex((c) => c.id === neighbour.id))
  }

  const row = (collection: Collection, index: number, count: number) => (
    <li
      key={collection.id}
      className={cx(
        'overflow-hidden rounded-xl border transition',
        collection.id === current ? 'border-accent-ink/60 bg-accent/12' : 'border-line bg-surface hover:border-accent-ink/60',
        collection.archived && 'opacity-70',
      )}
    >
      <Link to={`/colecoes/${collection.id}`} aria-current={collection.id === current ? 'page' : undefined} className="flex min-h-15 items-center gap-3 px-2.5 py-2 active:bg-surface-2">
        <Cover collection={collection} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 font-display leading-snug font-semibold wrap-break-word">{collection.title}</span>
          <span className="text-xs text-ink-2 tabular-nums">
            {collection.kind === 'tracker'
              ? `Rastreador · ${collection.habits?.length ?? 0} ${collection.habits?.length === 1 ? 'hábito' : 'hábitos'}`
              : count === 0
                ? 'Nada aberto'
                : `${count} ${count === 1 ? 'aberta' : 'abertas'}`}
            {collection.template && ' · modelo'}
          </span>
        </span>
      </Link>
      {organizing && (
        <div className="flex items-center justify-end gap-0.5 border-t border-line px-1 py-0.5">
          {!collection.archived && (
            <>
              <IconButton label={`Subir ${collection.title}`} onClick={() => step(collection, -1)} disabled={index === 0}>
                <ChevronUp size={18} />
              </IconButton>
              <IconButton label={`Descer ${collection.title}`} onClick={() => step(collection, 1)} disabled={index === (shown?.length ?? 0) - 1}>
                <ChevronDown size={18} />
              </IconButton>
            </>
          )}
          <IconButton label={`Desenhar a capa de ${collection.title}`} onClick={() => setDrawing(collection)}>
            <Paintbrush size={17} />
          </IconButton>
          <IconButton
            label={collection.archived ? `Desarquivar ${collection.title}` : `Arquivar ${collection.title}`}
            onClick={() => void archiveCollection(collection.id, !collection.archived)}
          >
            {collection.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}
          </IconButton>
        </div>
      )}
    </li>
  )

  if (!all || !shown) return <SkeletonLines lines={3} />
  return (
    <>
      {shown.length > 0 && (
        <ul aria-label="Coleções" className="space-y-2">
          {shown.map((collection, index) => row(collection, index, counts?.get(collection.id) ?? 0))}
        </ul>
      )}
      {shown.length === 0 && archived.length === 0 && (
        <p className="text-sm text-ink-2">Uma coleção junta o que é de um assunto: um projeto, livros para ler, ideias de presente.</p>
      )}
      <form
        className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl border border-dashed border-line bg-paper/80 p-3"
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
        />
        <Button type="submit" size="sm" className="h-11" disabled={!title.trim()}>
          <Plus size={16} /> Criar
        </Button>
        <Select value={model} onChange={(event) => pick(event.target.value)} aria-label="Começar de um modelo" className="col-span-2">
          <option value="">Em branco</option>
          <optgroup label="Modelos">
            {BUILT_IN.map((m) => (
              <option key={m.key} value={m.key}>
                {m.title} · {m.about}
              </option>
            ))}
          </optgroup>
          {own.length > 0 && (
            <optgroup label="Seus modelos">
              {own.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      </form>
      {archived.length > 0 && (
        <details className="mt-6" open={organizing || undefined}>
          <summary className="w-fit cursor-pointer rounded-md bg-paper px-1 text-sm font-medium text-ink-2 hover:text-ink">
            Arquivadas ({archived.length})
          </summary>
          <ul aria-label="Coleções arquivadas" className="mt-3 space-y-2">
            {archived.map((collection, index) => row(collection, index, counts?.get(collection.id) ?? 0))}
          </ul>
        </details>
      )}
      {drawing && (
        <DrawingSheet
          library={CoverLibrary}
          label={`Capa de ${drawing.title}`}
          drawing={drawing.cover}
          onClose={() => setDrawing(undefined)}
          onSave={(cover) => {
            void setCover(drawing.id, cover.strokes.length > 0 ? cover : undefined)
            setDrawing(undefined)
          }}
        />
      )}
    </>
  )
}
