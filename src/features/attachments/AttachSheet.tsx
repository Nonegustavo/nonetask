import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, FolderOpen, Image, Link2 } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Button, Field, TextInput, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Attachment, DayKey } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { indexOrder } from '../collections/store'
import { MediaLibrary } from './MediaLibrary'
import { normalizeUrl } from './store'

export type AttachTab = 'media' | 'link' | 'day' | 'collection'
type Tab = AttachTab

/** The kinds of attachment, with their names and icons (the sheet's tabs, and the + of the writing bar). */
export const ATTACH_TABS: [Tab, string, typeof Link2][] = [
  ['media', 'Foto, áudio ou desenho', Image],
  ['link', 'Link', Link2],
  ['day', 'Dia', CalendarDays],
  ['collection', 'Coleção', FolderOpen],
]

/**
 * What can be attached to a bullet: a photo, audio or drawing from the attachments area (or a new one
 * made there), a web link, a day's page or a collection.
 */
export function AttachSheet({ onAttach, onClose, start = 'media' }: { onAttach: (attachment: Attachment) => void; onClose: () => void; start?: Tab }) {
  const [tab, setTab] = useState<Tab>(start)
  const [url, setUrl] = useState('')
  const [label, setLabel] = useState('')
  const [day, setDay] = useState<DayKey>(dayKey())
  const collections = useLiveQuery(async () => indexOrder(await db.collections.toArray(), false), [])
  const link = normalizeUrl(url)
  const pick = (attachment: Attachment) => {
    onAttach(attachment)
    onClose()
  }

  return (
    <Modal open title="Anexar" onClose={onClose}>
      <div className="space-y-4">
        <div role="tablist" aria-label="O que anexar" className="grid grid-cols-4 gap-1">
          {ATTACH_TABS.map(([key, name, Icon]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cx(
                'flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center text-[11px] leading-tight transition',
                tab === key ? 'bg-accent/15 text-accent-ink' : 'text-ink-2 hover:bg-surface-2',
              )}
            >
              <Icon size={20} />
              {name}
            </button>
          ))}
        </div>

        {tab === 'media' && <MediaLibrary onPick={(media) => pick({ kind: 'media', id: media.id })} />}

        {tab === 'link' && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (link) pick({ kind: 'link', url: link, ...(label.trim() && { label: label.trim() }) })
            }}
          >
            <Field label="Endereço">
              <TextInput value={url} onChange={(event) => setUrl(event.target.value)} inputMode="url" autoFocus placeholder="exemplo.com/pagina" />
            </Field>
            <Field label="Nome (opcional)">
              <TextInput value={label} onChange={(event) => setLabel(event.target.value)} maxLength={60} />
            </Field>
            {url.trim() && !link && <p className="text-sm text-critical">Isso não parece um endereço da web.</p>}
            <Button type="submit" variant="primary" className="w-full" disabled={!link}>
              Anexar link
            </Button>
          </form>
        )}

        {tab === 'day' && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (day) pick({ kind: 'day', date: day })
            }}
          >
            <Field label="Dia">
              <TextInput type="date" value={day} onChange={(event) => setDay(event.target.value as DayKey)} />
            </Field>
            <Button type="submit" variant="primary" className="w-full" disabled={!day}>
              Anexar o dia
            </Button>
          </form>
        )}

        {tab === 'collection' &&
          (collections?.length ? (
            <ul className="divide-y divide-line">
              {collections.map((collection) => (
                <li key={collection.id}>
                  <button
                    type="button"
                    onClick={() => pick({ kind: 'collection', id: collection.id })}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-surface-2"
                  >
                    <FolderOpen size={17} className="text-ink-2" />
                    <span className="truncate">{collection.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">Nenhuma coleção ainda.</p>
          ))}
      </div>
    </Modal>
  )
}
