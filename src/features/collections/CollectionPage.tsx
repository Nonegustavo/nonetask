import { useLiveQuery } from 'dexie-react-hooks'
import { Eye, EyeOff, Paintbrush, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { Confirm, Modal } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { Button, Field, IconButton, Page, Switch, TextInput, cx } from '../../components/ui'
import { pageRows } from '../../db/pages'
import { db } from '../../db/schema'
import { useWide } from '../../lib/useWide'
import { Bullets } from '../journal/Bullets'
import { CopyPageButton } from '../journal/CopyPageButton'
import { isOn, type JournalPage } from '../journal/logic'
import { DrawingSheet } from '../drawing/DrawingSheet'
import { Cover } from './Cover'
import { CoverLibrary } from './CoverLibrary'
import { Backlinks } from './Backlinks'
import { rememberCollection } from './last'
import { deleteCollection, renameCollection, restoreCollection, setCover, updateCollection } from './store'
import { TrackerGrid } from './TrackerGrid'

/**
 * One collection: its bullets on the dot grid, written like a day's page. Renamed or deleted from the top.
 *
 * When another collection is asked for (on the computer the list is beside it), the page stays and what is on it
 * changes: the one that was there until all of the next is read, then the next at once, coming in with a short
 * fade. `enter` is how the page itself comes in (see Page).
 */
export default function CollectionPage({ enter }: { enter?: 'side' }) {
  const { id: asked = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const wide = useWide()
  // The collection and its bullets, read together and marked with whose they are: until the one asked for is read,
  // this is still the one before it. A collection of null: read, and not there.
  const read = useLiveQuery(async () => {
    const page: JournalPage = { log: 'collection', collection: asked }
    const collection = (await db.collections.get(asked)) ?? null
    const rows = await pageRows(page)
    return { id: asked, collection, entries: rows.filter((entry) => isOn(entry, page)) }
  }, [asked])
  // The collection on the page.
  const id = read?.id ?? asked
  const collection = read?.collection ?? undefined
  const entries = read?.entries
  const [setting, setSetting] = useState<{ title: string; hint: string; tracker: boolean; template: boolean }>()
  const [deleting, setDeleting] = useState(false)
  const [drawing, setDrawing] = useState(false)
  // Which collection the page showed last, and whether it took the place of another one there.
  const [shown, setShown] = useState<{ id: string; swapped: boolean }>()
  if (read && shown?.id !== read.id) {
    setShown({ id: read.id, swapped: shown !== undefined })
    // What was open over the page was the other collection's.
    setSetting(undefined)
    setDeleting(false)
    setDrawing(false)
  }

  const current = read?.id === asked
  const there = current && !!collection && !collection.deleted
  useEffect(() => {
    if (there) rememberCollection(asked)
  }, [there, asked])

  if (current && (!collection || collection.deleted)) return <Navigate to="/colecoes" replace />

  const remove = async () => {
    const removed = await deleteCollection(id)
    navigate('/colecoes', { replace: true })
    if (removed) toast({ message: 'Coleção apagada', action: { label: 'Desfazer', onClick: () => void restoreCollection(removed) } })
  }

  return (
    <Page
      title={collection?.title ?? ''}
      lead={collection && <Cover collection={collection} />}
      enter={enter}
      // On the computer the list is beside it.
      back={wide ? undefined : { to: '/colecoes', label: 'Coleções' }}
      actions={
        <>
          <CopyPageButton page={{ log: 'collection', collection: id }} title={collection?.title ?? ''} hideDone={!!collection?.hideDone} />
          {/* Done tasks and events: shown (crossed) or left off the page, as on the days. */}
          <IconButton
            label={collection?.hideDone ? 'Mostrar concluídas' : 'Ocultar concluídas'}
            aria-pressed={!!collection?.hideDone}
            onClick={() => void updateCollection(id, { hideDone: collection?.hideDone ? undefined : true })}
          >
            {collection?.hideDone ? <EyeOff size={19} /> : <Eye size={19} />}
          </IconButton>
          {/* On a phone five buttons leave the title a third of the line: the cover and the trash are in the
              collection's sheet there (the pencil). */}
          <IconButton label="Desenhar a capa" className="max-sm:hidden" onClick={() => setDrawing(true)}>
            <Paintbrush size={19} />
          </IconButton>
          <IconButton
            label="Ajustes da coleção"
            onClick={() =>
              collection &&
              setSetting({ title: collection.title, hint: collection.hint ?? '', tracker: collection.kind === 'tracker', template: !!collection.template })
            }
          >
            <Pencil size={19} />
          </IconButton>
          <IconButton label="Apagar coleção" className="max-sm:hidden" onClick={() => setDeleting(true)}>
            <Trash2 size={19} />
          </IconButton>
        </>
      }
    >
      <article className="paper flex-1" aria-label={collection?.title ?? 'Coleção'}>
        {/* The page of another collection is a new one (nothing of the one before goes on in it): it fades in, and
            the paper around it stays. Until it is read, the one before waits out of sight: the screen has already
            gone back to its top for the next one. */}
        <div key={id} className={cx(shown?.swapped && 'animate-fade', read && !current && 'invisible')}>
          {collection?.kind === 'tracker' && <TrackerGrid collection={collection} />}
          <Bullets
            page={{ log: 'collection', collection: id }}
            entries={entries}
            empty=""
            adder={{ placeholder: collection?.hint ?? 'Escreva aqui…' }}
            hideDone={!!collection?.hideDone}
          />
          <Backlinks id={id} />
        </div>
      </article>

      {drawing && collection && (
        <DrawingSheet
          library={CoverLibrary}
          label={`Capa de ${collection.title}`}
          drawing={collection.cover}
          onClose={() => setDrawing(false)}
          onSave={(cover) => {
            void setCover(id, cover.strokes.length > 0 ? cover : undefined)
            setDrawing(false)
          }}
        />
      )}

      <Modal open={setting !== undefined} title="Ajustes da coleção" onClose={() => setSetting(undefined)}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!setting?.title.trim()) return
            void Promise.all([
              renameCollection(id, setting.title),
              updateCollection(id, {
                hint: setting.hint.trim() || undefined,
                kind: setting.tracker ? 'tracker' : undefined,
                template: setting.template || undefined,
              }),
            ]).then(() => setSetting(undefined))
          }}
        >
          <Field label="Nome">
            <TextInput value={setting?.title ?? ''} onChange={(event) => setSetting((now) => now && { ...now, title: event.target.value })} autoFocus />
          </Field>
          <Field label="Sugestão da linha vazia" hint="O que aparece apagado onde se escreve, como “Título — autor”.">
            <TextInput value={setting?.hint ?? ''} placeholder="Escreva aqui…" onChange={(event) => setSetting((now) => now && { ...now, hint: event.target.value })} />
          </Field>
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-medium">Rastreador de hábitos</span>
              <span className="block text-xs text-muted">Uma grade do mês em cima dos bullets.</span>
            </span>
            <Switch label="Rastreador de hábitos" checked={!!setting?.tracker} onChange={(tracker) => setSetting((now) => now && { ...now, tracker })} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-medium">Usar como modelo</span>
              <span className="block text-xs text-muted">Aparece em “Nova coleção”, que copia os bullets e os hábitos dela.</span>
            </span>
            <Switch label="Usar como modelo" checked={!!setting?.template} onChange={(template) => setSetting((now) => now && { ...now, template })} />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!setting?.title.trim()}>
            Salvar
          </Button>
          {/* What the top of the page has no room for on a phone. */}
          <div className="flex gap-2 border-t border-line pt-4 sm:hidden">
            <Button
              className="min-w-0 flex-1"
              onClick={() => {
                setSetting(undefined)
                setDrawing(true)
              }}
            >
              <Paintbrush size={16} /> Desenhar a capa
            </Button>
            <Button
              variant="ghost"
              className="text-critical hover:text-critical"
              onClick={() => {
                setSetting(undefined)
                setDeleting(true)
              }}
            >
              <Trash2 size={16} /> Apagar
            </Button>
          </div>
        </form>
      </Modal>

      {deleting && (
        <Confirm
          title="Apagar coleção?"
          message={`"${collection?.title ?? ''}" e tudo o que está nela vão para a lixeira, onde ficam por 30 dias.`}
          confirmLabel="Apagar"
          danger
          onConfirm={() => void remove()}
          onClose={() => setDeleting(false)}
        />
      )}
    </Page>
  )
}
