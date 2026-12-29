import { useLiveQuery } from 'dexie-react-hooks'
import { AudioLines, CalendarDays, FolderOpen, Image, Link2, PenLine, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Attachment, Media } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { useWithSearch } from '../search/way'
import { linkName, mediaName } from './store'
import { Viewer } from './Viewer'

const CHIP = 'inline-flex h-6 max-w-44 min-w-0 items-center gap-1 rounded-full bg-surface-2 px-2 text-xs text-ink-2 transition hover:text-ink active:scale-95'

/**
 * What is attached to a bullet, at its end: a link opens the site, a day or a collection opens its page,
 * and a photo, audio or drawing opens in the viewer (no thumbnail on the page, only its button). With
 * `onRemove`, each one has an X to take it off.
 */
export function AttachmentChips({ attach, className, onRemove }: { attach: Attachment[]; className?: string; onRemove?: (index: number) => void }) {
  return (
    // Holding a chip doesn't lift the line to move it.
    <span className={cx('flex flex-wrap items-center gap-1', className)} onPointerDown={(event) => event.stopPropagation()}>
      {attach.map((attachment, index) => (
        <span key={`${attachment.kind}:${index}`} className="inline-flex min-w-0 items-center">
          <Chip attachment={attachment} />
          {onRemove && (
            <button type="button" aria-label="Tirar o anexo" onClick={() => onRemove(index)} className="-ml-1 flex size-6 items-center justify-center rounded-full text-muted hover:text-ink">
              <X size={13} />
            </button>
          )}
        </span>
      ))}
    </span>
  )
}

function Chip({ attachment }: { attachment: Attachment }) {
  const withSearch = useWithSearch()
  if (attachment.kind === 'link')
    return (
      <a href={attachment.url} target="_blank" rel="noopener noreferrer" className={CHIP} title={attachment.url}>
        <Link2 size={13} className="shrink-0" />
        <span className="truncate">{linkName(attachment)}</span>
      </a>
    )
  if (attachment.kind === 'day')
    return (
      <Link to={withSearch(`/?dia=${attachment.date}`)} className={CHIP} title={formatDay(attachment.date)}>
        <CalendarDays size={13} className="shrink-0" />
        <span className="tabular-nums">{formatDay(attachment.date, 'dd/MM')}</span>
      </Link>
    )
  if (attachment.kind === 'collection') return <CollectionChip id={attachment.id} />
  return <MediaChip id={attachment.id} />
}

function CollectionChip({ id }: { id: string }) {
  const collection = useLiveQuery(() => db.collections.get(id), [id])
  const withSearch = useWithSearch()
  return (
    <Link to={withSearch(`/colecoes/${id}`)} className={CHIP}>
      <FolderOpen size={13} className="shrink-0" />
      <span className="truncate">{collection && !collection.deleted ? collection.title : 'coleção'}</span>
    </Link>
  )
}

const MEDIA_ICON: Record<Media['kind'], typeof Image> = { photo: Image, audio: AudioLines, drawing: PenLine }

function MediaChip({ id }: { id: string }) {
  const media = useLiveQuery(() => db.media.get(id), [id])
  const [open, setOpen] = useState(false)
  if (!media || media.gone) return <span className={cx(CHIP, 'opacity-60')}>anexo apagado</span>
  const Icon = MEDIA_ICON[media.kind]
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={CHIP} aria-label={`Ver ${mediaName(media)}`}>
        <Icon size={13} className="shrink-0" />
        <span className="truncate">{mediaName(media)}</span>
      </button>
      {open && <Viewer media={media} onClose={() => setOpen(false)} />}
    </>
  )
}
