import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArchiveRestore, ArrowUpDown, Check, ChevronDown, ChevronUp, Paintbrush, Plus, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useReveal } from '../../components/reveal'
import { screenOnPage } from '../../components/screenMotion'
import { useToast } from '../../components/Toast'
import { Button, IconButton, Page, Select, SkeletonLines, TextInput, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Collection } from '../../db/types'
import { reducedMotion } from '../../lib/motion'
import { useWide } from '../../lib/useWide'
import { DrawingSheet } from '../drawing/DrawingSheet'
import { SearchButton } from '../search/SearchButton'
import { stepAside, useHoldDrag } from '../journal/reorder'
import { useSwapMotion } from '../journal/swapMotion'
import CollectionPage from './CollectionPage'
import { Cover } from './Cover'
import { CoverLibrary } from './CoverLibrary'
import { lastCollection, openingCollection } from './last'
import { archiveCollection, createCollection, indexOrder, moveCollection, openCounts, placeAmongAll, setCover } from './store'
import { BUILT_IN, modelOf, type CollectionModel } from './templates'

/**
 * The collections: pages about one subject (a project, a reading list), as the Bullet Journal keeps them. A list,
 * each one a button with its cover, its name and what is open in it. On the phone the list is a screen, and a
 * collection opens over it, coming in from the right; the list stays under it as it was left, and is there again
 * when the collection goes back out. On the computer the list stays at the left and the collection chosen is
 * beside it.
 */
export default function CollectionsPage() {
  const { id } = useParams()
  const wide = useWide()
  const collections = useLiveQuery(async () => indexOrder(await db.collections.toArray()), [])
  const [organizing, setOrganizing] = useState(false)
  // Whether the collection open on the phone was opened from the list (it slides in over it) or was already there
  // when the screen opened (it comes in as any screen does).
  const [open, setOpen] = useState({ id, fromList: false })
  if (open.id !== id) setOpen({ id, fromList: !!id && (open.id ? open.fromList : true) })

  const actions = (
    <>
      <div className="flex">
        <SearchButton />
        <Link to="/lixeira" aria-label="Lixeira" title="Lixeira" className="flex size-10 items-center justify-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink">
          <Trash2 size={19} />
        </Link>
      </div>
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
    return (
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Under a collection the list gives way a little to the left, and nothing in it answers. */}
        <div
          inert={!!id}
          className={cx(
            'flex min-h-0 flex-1 flex-col transition-[translate,opacity] duration-[260ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]',
            id && '-translate-x-[18%] opacity-50',
          )}
        >
          <Page title="Coleções" actions={actions}>
            <article className="paper flex-1" aria-label="Índice das coleções">
              {list}
            </article>
          </Page>
        </div>
        {id && (
          <Over covers={!open.fromList}>
            <CollectionPage enter={open.fromList ? 'side' : undefined} />
          </Over>
        )}
      </div>
    )
  }

  const opening = collections && openingCollection(collections, lastCollection())
  let page: ReactNode = null
  if (id) page = <CollectionPage />
  else if (opening) page = <Navigate to={`/colecoes/${opening}`} replace />
  else if (collections) page = <p className="px-10 py-24 text-center text-sm text-muted">Crie uma coleção ao lado, e ela abre aqui.</p>
  return (
    <div className="flex min-h-dvh">
      <Beside current={id}>
        <header className="mb-5 flex min-h-11 items-center justify-between gap-2">
          <h2 className="font-display text-xl leading-tight font-bold">Coleções</h2>
          <div className="flex shrink-0 items-center gap-1">{actions}</div>
        </header>
        {list}
      </Beside>
      <div className="min-w-0 flex-1">{page}</div>
    </div>
  )
}

/**
 * A collection over the list, on the phone. When it goes, a copy of it slides back out to the right
 * (screenMotion.ts). `covers`: the list isn't to be seen under it while it comes in (it didn't come from the list).
 */
function Over({ covers, children }: { covers: boolean; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (layer.current) return screenOnPage(layer.current)
  }, [])
  return (
    <div ref={layer} className={cx('absolute inset-0 z-10 flex flex-col', covers && 'bg-plane')}>
      {children}
    </div>
  )
}

/** How far from the top and the bottom of the list the open collection's row is kept. */
const ROW_CLEAR = 16

/**
 * The list at the left of the computer's screen. It comes in as a page does, once it is read, and it scrolls by
 * itself to the row of the collection that is open: at once the first time, gliding there after that.
 */
function Beside({ current, children }: { current?: string; children: ReactNode }) {
  const section = useRef<HTMLElement>(null)
  const shown = useReveal(section)
  // The collection the list was last scrolled to.
  const at = useRef<string>(undefined)
  useLayoutEffect(() => {
    const scroller = section.current
    if (!scroller || !current || at.current === current) return
    // Not drawn yet: the list is still being read, or the collection has just been made.
    const row = scroller.querySelector<HTMLElement>(`[data-collection-id="${CSS.escape(current)}"]`)
    if (!row) return
    const first = at.current === undefined
    at.current = current
    const box = scroller.getBoundingClientRect()
    const rect = row.getBoundingClientRect()
    if (rect.top >= box.top + ROW_CLEAR && rect.bottom <= box.bottom - ROW_CLEAR) return
    const top = scroller.scrollTop + rect.top - box.top - (box.height - rect.height) / 2
    scroller.scrollTo({ top, behavior: first || reducedMotion() ? 'auto' : 'smooth' })
  })
  return (
    <section
      ref={section}
      aria-label="Índice das coleções"
      className={cx('sticky top-0 h-dvh w-[300px] shrink-0 overflow-y-auto border-r border-line px-5 pt-8 pb-8 xl:w-[340px]', shown ? 'animate-enter' : 'opacity-0')}
    >
      {children}
    </section>
  )
}

/** What changes places in the list and glides there: the collections, and what comes under them. */
const GLIDES = '[data-collection-id], [data-glides]'
const glideKey = (element: Element): string => element.getAttribute('data-collection-id') ?? element.getAttribute('data-glides') ?? ''
/** The space between two rows of the list (`gap-2`). */
const ROW_GAP = 8

/**
 * The list itself, then where a new one is made, then the ones put away. A row held is lifted and goes where it is
 * dragged, the others making room for it; "Organizar" opens under each row the buttons that move it, draw its
 * cover and put it away.
 */
function CollectionList({ all, current, organizing }: { all: Collection[] | undefined; current?: string; organizing: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const counts = useLiveQuery(async () => openCounts(await db.entries.where('log').equals('collection').toArray()), [])
  const [title, setTitle] = useState('')
  // The model the new collection starts from: '' none, a built-in one's key, or a collection's id.
  const [model, setModel] = useState('')
  const [drawing, setDrawing] = useState<Collection>()
  // A row just dropped is drawn in its new place at once: the order of the rows until what was saved is read again.
  const [dropped, setDropped] = useState<{ of: Collection[]; ids: string[] }>()

  const listed = all?.filter((c) => !c.archived)
  const shown = listed && dropped && dropped.of === all ? dropped.ids.flatMap((id) => listed.find((c) => c.id === id) ?? []) : listed
  const archived = all?.filter((c) => c.archived) ?? []

  // The rows that change places glide there.
  const root = useRef<HTMLDivElement>(null)
  const glide = useSwapMotion(root, GLIDES, glideKey)

  /** Puts a row where it was dropped: before the `index`th of the other rows shown. */
  const drop = (id: string, index: number) => {
    if (!all || !shown) return
    // From where the finger left it, back to its place or on to the new one.
    glide()
    const others = shown.filter((c) => c.id !== id)
    const ids = [...others.slice(0, index).map((c) => c.id), id, ...others.slice(index).map((c) => c.id)]
    if (ids.every((other, i) => other === shown[i].id)) return
    setDropped({ of: all, ids })
    void moveCollection(id, placeAmongAll(all, shown, id, index))
  }
  const { list, dragging, start } = useHoldDrag({
    others: (id) => (shown ?? []).filter((c) => c.id !== id).map((c) => ({ id: c.id, last: c.id })),
    selector: (id) => `[data-collection-id="${CSS.escape(id)}"]`,
    onDrop: drop,
    scrolls: true,
  })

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
  const move = (collection: Collection, by: -1 | 1) => {
    if (!all || !shown) return
    const at = shown.findIndex((c) => c.id === collection.id)
    const neighbour = shown[at + by]
    if (!neighbour) return
    glide()
    void moveCollection(collection.id, all.findIndex((c) => c.id === neighbour.id))
  }

  /** Puts a collection away, or back in the list. Put away, it can be brought back from the notice. */
  const putAway = (collection: Collection) => {
    glide()
    void archiveCollection(collection.id, !collection.archived)
    if (collection.archived) return
    toast({
      message: 'Coleção arquivada',
      action: {
        label: 'Desfazer',
        onClick: () => {
          glide()
          void archiveCollection(collection.id, false)
        },
      },
    })
  }

  // The place the row being dragged left, among the rows shown.
  const from = dragging && shown ? shown.findIndex((c) => c.id === dragging.id) : -1

  const row = (collection: Collection, index: number, count: number) => {
    const lifted = dragging?.id === collection.id ? dragging : undefined
    // While a row is dragged, the ones between where it was and where it would go give it their place: each one
    // step up or down, as far as the lifted row is tall.
    const step = dragging && !lifted && !collection.archived && from >= 0 ? stepAside(index, from, dragging.index) : 0
    return (
      <li
        key={collection.id}
        data-collection-id={collection.id}
        // Held, a row of the list is lifted and dragged to its place (the archived ones have none).
        onPointerDown={collection.archived ? undefined : (event) => start(event, collection.id)}
        className={cx(
          'relative overflow-hidden rounded-xl border select-none [-webkit-touch-callout:none]',
          // Only while a row is dragged do the others ease to their places: dropped, they are already there.
          lifted ? 'z-10 shadow-lg ring-1 shadow-black/40 ring-line light:shadow-black/10' : dragging ? 'transition-transform duration-200 ease-out' : 'transition-colors',
          collection.id === current ? 'border-accent-ink/60 bg-accent/12' : 'border-line bg-surface hover:border-accent-ink/60',
          collection.archived && 'opacity-70',
        )}
        style={
          lifted
            ? // Lifted, nothing of the rows it passes over shows through it.
              { transform: `translateY(${lifted.dy}px)`, backgroundColor: 'var(--surface-2)' }
            : step
              ? { transform: `translateY(${step * (dragging!.height + ROW_GAP)}px)` }
              : undefined
        }
      >
        <Link
          to={`/colecoes/${collection.id}`}
          aria-current={collection.id === current ? 'page' : undefined}
          // The browser's own drag of a link would take the row from the hold.
          draggable={false}
          className="flex min-h-15 items-center gap-3 px-2.5 py-2 active:bg-surface-2"
        >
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
        {/* The buttons of "Organizar" open and close under the row (a row of the grid that goes from nothing to its
            height); closed, they aren't there for a tap, a key or a screen reader. */}
        <div
          inert={!organizing}
          onPointerDown={(event) => event.stopPropagation()}
          className={cx('grid transition-[grid-template-rows] duration-200 ease-out', organizing ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex items-center justify-end gap-0.5 border-t border-line px-1 py-0.5">
              {!collection.archived && (
                <>
                  <IconButton label={`Subir ${collection.title}`} onClick={() => move(collection, -1)} disabled={index === 0}>
                    <ChevronUp size={18} />
                  </IconButton>
                  <IconButton label={`Descer ${collection.title}`} onClick={() => move(collection, 1)} disabled={index === (shown?.length ?? 0) - 1}>
                    <ChevronDown size={18} />
                  </IconButton>
                </>
              )}
              <IconButton label={`Desenhar a capa de ${collection.title}`} onClick={() => setDrawing(collection)}>
                <Paintbrush size={17} />
              </IconButton>
              <IconButton label={collection.archived ? `Desarquivar ${collection.title}` : `Arquivar ${collection.title}`} onClick={() => putAway(collection)}>
                {collection.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}
              </IconButton>
            </div>
          </div>
        </div>
      </li>
    )
  }

  if (!all || !shown) return <SkeletonLines lines={3} />
  return (
    <div ref={root}>
      {shown.length > 0 && (
        <ul ref={list} aria-label="Coleções" className="flex flex-col gap-2">
          {shown.map((collection, index) => row(collection, index, counts?.get(collection.id) ?? 0))}
        </ul>
      )}
      {shown.length === 0 && archived.length === 0 && (
        <p className="text-sm text-ink-2">Uma coleção junta o que é de um assunto: um projeto, livros para ler, ideias de presente.</p>
      )}
      <form
        data-glides="new"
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
        <details data-glides="archived" className="mt-6" open={organizing || undefined}>
          <summary className="w-fit cursor-pointer rounded-md bg-paper px-1 text-sm font-medium text-ink-2 hover:text-ink">
            Arquivadas ({archived.length})
          </summary>
          <ul aria-label="Coleções arquivadas" className="mt-3 flex flex-col gap-2">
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
    </div>
  )
}
