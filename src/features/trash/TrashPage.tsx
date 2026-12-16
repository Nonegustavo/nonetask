import { useLiveQuery } from 'dexie-react-hooks'
import { FolderOpen, Image, Mic, PenLine, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Confirm } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { Button, Card, IconButton, Page, SkeletonLines } from '../../components/ui'
import { db } from '../../db/schema'
import type { Entry, Media } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { monthLabel } from '../../lib/months'
import { LineText } from '../journal/Bullets'
import { Sign, signShape } from '../journal/Sign'
import { SignActions } from '../journal/SignActions'
import { daysLeft, forget, purgeTrash, readTrash, restoreCollectionFromTrash, restoreEntry, restoreMedia, TRASH_DAYS } from './store'

/**
 * What was deleted, for 30 days: bullets, collections and attachments. Each can come back where it was
 * (a bullet can also go to another page), or go for good; after 30 days the trash forgets it by itself.
 */
export default function TrashPage() {
  const trash = useLiveQuery(() => readTrash(), [])
  const titles = useLiveQuery(async () => new Map((await db.collections.toArray()).map((c) => [c.id, c.title])), [])
  const toast = useToast()
  const [moving, setMoving] = useState<Entry>()
  const [emptying, setEmptying] = useState(false)
  useEffect(() => {
    void purgeTrash()
  }, [])

  const empty = trash && trash.entries.length + trash.collections.length + trash.media.length === 0
  const emptyAll = async () => {
    if (!trash) return
    await forget('entry', trash.entries.map((e) => e.id))
    await forget('collection', trash.collections.map((c) => c.id))
    await forget('media', trash.media.map((m) => m.id))
    toast({ message: 'Lixeira esvaziada' })
  }

  return (
    <Page
      title="Lixeira"
      subtitle={`O que foi apagado fica aqui por ${TRASH_DAYS} dias`}
      back={{ to: '/ajustes', label: 'Ajustes' }}
      actions={
        !empty && (
          <Button size="sm" variant="ghost" className="text-critical" onClick={() => setEmptying(true)}>
            Esvaziar
          </Button>
        )
      }
    >
      {!trash ? (
        <SkeletonLines lines={3} />
      ) : empty ? (
        <p className="text-sm text-ink-2">A lixeira está vazia.</p>
      ) : (
        <>
          {trash.collections.length > 0 && (
            <Section title="Coleções">
              {trash.collections.map((c) => (
                <Row
                  key={c.id}
                  icon={<FolderOpen size={18} className="text-accent-ink" />}
                  text={c.title}
                  where="Coleção"
                  trashedAt={c.trashedAt!}
                  onRestore={() => void restoreCollectionFromTrash(c.id).then(() => toast({ message: 'Coleção restaurada' }))}
                  onForget={() => void forget('collection', [c.id])}
                />
              ))}
            </Section>
          )}
          {trash.entries.length > 0 && (
            <Section title="Bullets">
              {trash.entries.map((e) => (
                <Row
                  key={e.id}
                  icon={
                    <span className="text-ink-2">
                      <Sign shape={signShape(e.type, e.status)} />
                    </span>
                  }
                  text={<LineText entry={e} struck={e.status === 'cancelled'} />}
                  where={whereWas(e, titles)}
                  trashedAt={e.trashedAt!}
                  onRestore={() => void restoreEntry(e.id).then(() => toast({ message: 'Bullet restaurado' }))}
                  onMove={() => setMoving(e)}
                  onForget={() => void forget('entry', [e.id])}
                />
              ))}
            </Section>
          )}
          {trash.media.length > 0 && (
            <Section title="Anexos">
              {trash.media.map((m) => (
                <Row
                  key={m.id}
                  icon={<MediaIcon media={m} />}
                  text={m.name || MEDIA_NAME[m.kind]}
                  where="Anexo"
                  trashedAt={m.trashedAt!}
                  onRestore={() => void restoreMedia(m.id).then(() => toast({ message: 'Anexo restaurado' }))}
                  onForget={() => void forget('media', [m.id])}
                />
              ))}
            </Section>
          )}
        </>
      )}
      {moving && <SignActions entry={moving} fromTrash onClose={() => setMoving(undefined)} />}
      {emptying && (
        <Confirm
          title="Esvaziar a lixeira?"
          message="Tudo o que está na lixeira sai do NoneTask de vez. Não dá para desfazer."
          confirmLabel="Esvaziar"
          danger
          onConfirm={() => void emptyAll()}
          onClose={() => setEmptying(false)}
        />
      )}
    </Page>
  )
}

const MEDIA_NAME = { photo: 'Foto', audio: 'Áudio', drawing: 'Desenho' } as const

function MediaIcon({ media }: { media: Media }) {
  const Icon = media.kind === 'photo' ? Image : media.kind === 'audio' ? Mic : PenLine
  return <Icon size={18} className="text-accent-ink" />
}

/** The page a bullet was on, in words. */
function whereWas(entry: Entry, titles?: Map<string, string>): string {
  if (entry.log === 'collection') return `Coleção ${titles?.get(entry.collection ?? '') ?? ''}`.trim()
  if (entry.log === 'daily' && entry.date) return formatDay(entry.date, "d 'de' MMMM 'de' yyyy")
  return entry.month ? monthLabel(entry.month) : ''
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-1 text-sm font-semibold text-ink-2">{title}</h2>
      <ul className="divide-y divide-line">{children}</ul>
    </Card>
  )
}

function Row({
  icon,
  text,
  where,
  trashedAt,
  onRestore,
  onMove,
  onForget,
}: {
  icon: ReactNode
  text: ReactNode
  where: string
  trashedAt: number
  onRestore: () => void
  onMove?: () => void
  onForget: () => void
}) {
  const left = daysLeft(trashedAt)
  return (
    <li className="flex items-center gap-2 py-2">
      <span className="flex size-7 shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{text}</span>
        <span className="block text-xs text-muted">
          {where} · {left === 0 ? 'sai hoje' : left === 1 ? 'sai amanhã' : `sai em ${left} dias`}
        </span>
      </span>
      <IconButton label="Restaurar" onClick={onRestore}>
        <RotateCcw size={18} />
      </IconButton>
      {onMove && (
        <Button size="sm" variant="ghost" onClick={onMove}>
          Migrar
        </Button>
      )}
      <IconButton label="Apagar de vez" onClick={onForget}>
        <Trash2 size={18} className="text-critical" />
      </IconButton>
    </li>
  )
}
