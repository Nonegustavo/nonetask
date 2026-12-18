import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Ellipsis, Mic, PenLine, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { Modal } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { Button, Empty, Field, IconButton, SkeletonLines, TextInput, cx } from '../../components/ui'
import { restore } from '../../db/repo'
import { db } from '../../db/schema'
import type { Media } from '../../db/types'
import { DrawingSheet } from '../drawing/DrawingSheet'
import { MediaThumb } from './MediaThumb'
// With the extension: on a disk that ignores case (Windows), './Recorder' finds recorder.ts first.
import { Recorder } from './Recorder.tsx'
import { addDrawing, addPhoto, deleteMedia, libraryOrder, mediaName, redraw, renameMedia } from './store'
import { Viewer } from './Viewer'

type Kind = Media['kind']
const KIND_NAME: Record<Kind, string> = { photo: 'Fotos', audio: 'Áudios', drawing: 'Desenhos' }

/**
 * The attachments area: every photo, audio and drawing, to be used again on any bullet. With `onPick`
 * it is where an attachment is chosen (a tap picks it); without, a tap opens it. "Novo" adds one: a
 * photo (camera or gallery), an audio (recorded or a file) or a drawing.
 */
export function MediaLibrary({ onPick, only, pickVerb = 'Anexar' }: { onPick?: (media: Media) => void; only?: Kind; pickVerb?: string }) {
  const rows = useLiveQuery(async () => libraryOrder(await db.media.toArray()), [])
  const toast = useToast()
  const [kind, setKind] = useState<Kind | 'all'>(only ?? 'all')
  const [making, setMaking] = useState<'menu' | 'audio' | 'drawing'>()
  const [viewing, setViewing] = useState<Media>()
  const [editing, setEditing] = useState<Media>()
  const [redrawing, setRedrawing] = useState<Media>()
  const photo = useRef<HTMLInputElement>(null)

  const made = (media: Media) => {
    setMaking(undefined)
    if (onPick) onPick(media)
  }

  const shown = rows?.filter((row) => kind === 'all' || row.kind === kind)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!only && (
          <div role="radiogroup" aria-label="Tipo de anexo" className="flex flex-wrap gap-1">
            {(['all', 'photo', 'audio', 'drawing'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={cx('h-8 rounded-full px-3 text-sm transition', kind === k ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink-2 hover:text-ink')}
              >
                {k === 'all' ? 'Todos' : KIND_NAME[k]}
              </button>
            ))}
          </div>
        )}
        <Button size="sm" variant="primary" className="ml-auto" onClick={() => setMaking('menu')}>
          <Plus size={16} /> Novo
        </Button>
      </div>

      {!shown ? (
        <SkeletonLines lines={2} />
      ) : shown.length === 0 ? (
        <Empty>Nenhum anexo ainda. Toque em Novo para pôr uma foto, um áudio ou um desenho.</Empty>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {shown.map((media) => (
            <li key={media.id} className="relative">
              <button
                type="button"
                onClick={() => (onPick ? onPick(media) : setViewing(media))}
                aria-label={onPick ? `${pickVerb} ${mediaName(media)}` : `Abrir ${mediaName(media)}`}
                className="block w-full overflow-hidden rounded-lg border border-line transition hover:border-accent-ink/60 active:scale-95"
              >
                <MediaThumb media={media} className="aspect-square w-full" />
              </button>
              <span className="mt-0.5 block truncate text-xs text-ink-2">{mediaName(media)}</span>
              {!onPick && (
                <IconButton label={`Opções de ${mediaName(media)}`} onClick={() => setEditing(media)} className="absolute top-0.5 right-0.5 bg-surface/80 backdrop-blur">
                  <Ellipsis size={16} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}

      <input
        ref={photo}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          setMaking(undefined)
          addPhoto(file)
            .then(made)
            .catch(() => toast({ message: 'Não deu para abrir essa imagem.' }))
        }}
      />

      <Modal open={making === 'menu'} title="Novo anexo" onClose={() => setMaking(undefined)}>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['Foto', Camera, () => photo.current?.click()],
              ['Áudio', Mic, () => setMaking('audio')],
              ['Desenho', PenLine, () => setMaking('drawing')],
            ] as const
          ).map(([label, Icon, go]) => (
            <button
              key={label}
              type="button"
              onClick={go}
              className="flex flex-col items-center gap-2 rounded-xl border border-line py-4 text-sm text-ink hover:bg-surface-2 active:scale-95"
            >
              <Icon size={24} className="text-accent-ink" />
              {label}
            </button>
          ))}
        </div>
      </Modal>
      {making === 'audio' && <Recorder onDone={made} onClose={() => setMaking(undefined)} />}
      {making === 'drawing' && (
        <DrawingSheet onClose={() => setMaking(undefined)} onSave={(drawing) => void addDrawing(drawing).then(made)} />
      )}
      {viewing && <Viewer media={viewing} onClose={() => setViewing(undefined)} />}
      {redrawing && (
        <DrawingSheet
          drawing={redrawing.drawing}
          onClose={() => setRedrawing(undefined)}
          onSave={(drawing) => {
            void redraw(redrawing.id, drawing)
            setRedrawing(undefined)
          }}
        />
      )}
      {editing && (
        <MediaOptions
          media={editing}
          onClose={() => setEditing(undefined)}
          onRedraw={() => {
            setRedrawing(editing)
            setEditing(undefined)
          }}
          onDelete={() => {
            const id = editing.id
            setEditing(undefined)
            void deleteMedia(id)
            toast({ message: 'Anexo na lixeira por 30 dias', action: { label: 'Desfazer', onClick: () => void restore(db.media, id) } })
          }}
        />
      )}
    </div>
  )
}

function MediaOptions({ media, onClose, onRedraw, onDelete }: { media: Media; onClose: () => void; onRedraw: () => void; onDelete: () => void }) {
  const [name, setName] = useState(media.name ?? '')
  return (
    <Modal open title={mediaName(media)} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void renameMedia(media.id, name).then(onClose)
        }}
      >
        <Field label="Nome">
          <TextInput value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder={mediaName({ ...media, name: undefined })} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {media.kind === 'drawing' && (
            <Button onClick={onRedraw}>
              <PenLine size={16} /> Redesenhar
            </Button>
          )}
          <Button variant="ghost" onClick={onDelete}>
            Apagar
          </Button>
          <Button type="submit" variant="primary" className="ml-auto">
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
