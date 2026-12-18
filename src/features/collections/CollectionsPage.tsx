import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArchiveRestore, ArrowUpDown, Check, ChevronLeft, ChevronRight, Paintbrush, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, IconButton, Page, Select, SkeletonLines, TextInput, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Collection } from '../../db/types'
import { DrawingSheet } from '../drawing/DrawingSheet'
import { CoverLibrary } from './CoverLibrary'
import { DrawingSvg } from '../drawing/DrawingSvg'
import { archiveCollection, createCollection, indexOrder, moveCollection, openCounts, setCover } from './store'
import { BUILT_IN, modelOf, type CollectionModel } from './templates'

/**
 * The index of the collections: pages about one subject (a project, a reading list), as the Bullet
 * Journal keeps them. A page like the days', filling the screen, with each collection a card with a
 * cover that can be drawn. "Organizar" moves them around and puts them away (archived ones wait at the
 * end, apart).
 */
export default function CollectionsPage() {
  const navigate = useNavigate()
  const all = useLiveQuery(async () => indexOrder(await db.collections.toArray()), [])
  const counts = useLiveQuery(async () => openCounts(await db.entries.where('log').equals('collection').toArray()), [])
  const [title, setTitle] = useState('')
  // The model the new collection starts from: '' none, a built-in one's key, or a collection's id.
  const [model, setModel] = useState('')
  const [organizing, setOrganizing] = useState(false)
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

  const tile = (collection: Collection, index: number, count: number) => (
    <li key={collection.id} className="relative">
      <Link
        to={`/colecoes/${collection.id}`}
        className={cx(
          'flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface transition hover:border-accent-ink/60 active:scale-[0.98]',
          collection.archived && 'opacity-70',
        )}
      >
        <span className="relative block aspect-square border-b border-line bg-paper">
          {collection.cover && collection.cover.strokes.length > 0 ? (
            <DrawingSvg drawing={collection.cover} label={`Capa de ${collection.title}`} className="size-full" />
          ) : (
            <span className="flex size-full items-center justify-center font-display text-5xl font-bold text-muted/70 uppercase" aria-hidden>
              {collection.title.trim().charAt(0)}
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 px-3 py-2">
          <span className="line-clamp-2 font-display leading-snug font-semibold">{collection.title}</span>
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
        <div className="absolute inset-x-1 top-1 flex items-center justify-between gap-0.5 rounded-lg bg-surface/90 p-0.5 shadow-sm backdrop-blur">
          {!collection.archived && (
            <>
              <IconButton label={`Mover ${collection.title} para antes`} onClick={() => step(collection, -1)} disabled={index === 0}>
                <ChevronLeft size={18} />
              </IconButton>
              <IconButton label={`Mover ${collection.title} para depois`} onClick={() => step(collection, 1)} disabled={index === (shown?.length ?? 0) - 1}>
                <ChevronRight size={18} />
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

  const grid = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  return (
    <Page
      title="Coleções"
      subtitle="Páginas por assunto"
      wide
      actions={
        <>
          <Link to="/lixeira" aria-label="Lixeira" title="Lixeira" className="flex size-10 items-center justify-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink">
            <Trash2 size={19} />
          </Link>
          {(all?.length ?? 0) > 0 && (
            <Button size="sm" variant={organizing ? 'primary' : 'secondary'} onClick={() => setOrganizing(!organizing)} aria-pressed={organizing}>
              {organizing ? <Check size={16} /> : <ArrowUpDown size={16} />}
              {organizing ? 'Pronto' : 'Organizar'}
            </Button>
          )}
        </>
      }
    >
      <article className="paper flex-1" aria-label="Índice das coleções">
        {!shown ? (
          <SkeletonLines lines={3} />
        ) : (
          <ul aria-label="Coleções" className={grid}>
            {shown.map((collection, index) => tile(collection, index, counts?.get(collection.id) ?? 0))}
            {/* On a phone, a line across the two columns (the name and "Criar", the model below): half the width
                cut both fields short. From there up, a tile like the others. */}
            <li className="max-sm:col-span-2">
              <form
                className="flex h-full flex-col justify-center gap-2 rounded-xl border border-dashed border-line bg-paper/80 p-3 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] sm:min-h-40"
                onSubmit={(event) => {
                  event.preventDefault()
                  void add()
                }}
              >
                <Select value={model} onChange={(event) => pick(event.target.value)} aria-label="Começar de um modelo" className="max-sm:order-last max-sm:col-span-2">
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
                <TextInput
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Nova coleção…"
                  aria-label="Nome da nova coleção"
                  enterKeyHint="done"
                />
                <Button type="submit" size="sm" className="max-sm:h-11" disabled={!title.trim()}>
                  <Plus size={16} /> Criar
                </Button>
              </form>
            </li>
          </ul>
        )}
        {shown?.length === 0 && archived.length === 0 && (
          <p className="g-line mt-3 text-sm text-ink-2">Uma coleção junta o que é de um assunto: um projeto, livros para ler, ideias de presente.</p>
        )}
        {archived.length > 0 && (
          <details className="mt-6" open={organizing || undefined}>
            <summary className="w-fit cursor-pointer rounded-md bg-paper px-1 text-sm font-medium text-ink-2 hover:text-ink">
              Arquivadas ({archived.length})
            </summary>
            <ul aria-label="Coleções arquivadas" className={cx(grid, 'mt-3')}>
              {archived.map((collection, index) => tile(collection, index, counts?.get(collection.id) ?? 0))}
            </ul>
          </details>
        )}
      </article>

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
    </Page>
  )
}
