import { Check, Copy, ListChecks, Pencil, Trash2, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { Modal } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { Button, Field, IconButton, Select, TextInput, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { db } from '../../db/schema'
import type { Entry, EntryType } from '../../db/types'
import { shiftDay } from '../../lib/dates'
import { feedback } from '../../lib/haptics'
import { monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { indexOrder } from '../collections/store'
import { copyBullets } from './copyPage'
import { canConclude, concludeAll, editAll, migrateAll, migrating, removeAll } from './group'
import type { JournalPage } from './logic'
import { entryMarks, signifiersOf } from './marks'
import { Sign, signShape } from './Sign'
import { putBack } from './store'

/** One list at a time has bullets marked: marking in another (the months of Futuro) lets go of the first. */
const STARTED = 'nonetask:selecting'

/** The bullets marked on a page: held to start, tapped to put in or take out; none left ends it. */
export function useSelection() {
  const id = useId()
  const [ids, setIds] = useState<ReadonlySet<string>>()
  const clear = useCallback(() => setIds(undefined), [])
  const start = (entry: string) => {
    window.dispatchEvent(new CustomEvent(STARTED, { detail: id }))
    setIds(new Set([entry]))
  }
  const toggle = (entry: string) => {
    feedback('type')
    setIds((now) => {
      const next = new Set(now)
      if (!next.delete(entry)) next.add(entry)
      return next.size > 0 ? next : undefined
    })
  }

  useEffect(() => {
    const other = (event: Event) => (event as CustomEvent<string>).detail !== id && clear()
    window.addEventListener(STARTED, other)
    return () => window.removeEventListener(STARTED, other)
  }, [id, clear])
  // Another screen, or another day: what was marked is let go.
  const { pathname, search } = useLocation()
  useEffect(() => clear, [pathname, search, clear])
  // Esc (and the phone's Back, through it) lets go too, once no sheet is open over the page.
  const on = ids !== undefined
  useEffect(() => {
    if (!on) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('[role="dialog"]')) clear()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [on, clear])

  return { ids, start, toggle, clear }
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * What can be done with the bullets marked, in the place of the phone's bottom bar (on the computer, at the foot
 * of the screen): conclude, edit, copy, delete. One alone is edited in its detailed editing (`onDetails`); several,
 * in what they can share.
 */
export function SelectionBar({
  page,
  entries,
  all,
  onDetails,
  onClear,
}: {
  page: JournalPage
  /** The ones marked, in the page's order. */
  entries: Entry[]
  /** Everything on the page. */
  all: Entry[]
  onDetails: (id: string) => void
  onClear: () => void
}) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const n = entries.length
  const toConclude = entries.filter(canConclude).length

  const undoable = (work: Promise<Entry[]>, message: (rows: number) => string) =>
    void work.then((before) => {
      onClear()
      toast({ message: message(n), action: { label: 'Desfazer', onClick: () => void putBack(before) } })
    })
  const conclude = () => {
    feedback('done')
    undoable(concludeAll(entries), () => count(toConclude, 'concluída', 'concluídas'))
  }
  const copy = () =>
    void copyBullets(page, entries.map((e) => e.id)).then((ok) => {
      if (ok) onClear()
      toast({ message: ok ? count(n, 'bullet copiado', 'bullets copiados') : 'Não deu para copiar' })
    })
  const edit = () => {
    if (n > 1) return setEditing(true)
    onClear()
    onDetails(entries[0].id)
  }

  const action = (label: string, Icon: LucideIcon, onClick: () => void, { disabled = false, danger = false } = {}) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-2 text-[11px] font-medium transition hover:bg-surface-2 active:bg-surface-2 disabled:pointer-events-none disabled:opacity-35',
        danger ? 'text-critical' : 'text-ink-2',
      )}
    >
      <Icon size={20} strokeWidth={1.8} className="my-1" aria-hidden />
      {label}
    </button>
  )

  return (
    <>
      {createPortal(
        <div
          role="toolbar"
          aria-label="Bullets marcados"
          data-tone="today"
          data-selecting=""
          data-closes-on-back=""
          className="fixed inset-x-0 bottom-0 z-[43] animate-fade border-t border-line bg-plane pb-[env(safe-area-inset-bottom)] lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:w-[30rem] lg:-translate-x-1/2 lg:rounded-2xl lg:border lg:bg-surface lg:p-1 lg:shadow-lg lg:shadow-black/40 lg:light:shadow-black/10"
        >
          <div className="mx-auto flex max-w-md items-center gap-0.5 px-1">
            <IconButton label="Desmarcar todos" onClick={onClear}>
              <X size={20} />
            </IconButton>
            <span aria-live="polite" className="w-16 shrink-0 text-center text-xs font-medium text-ink tabular-nums">
              {count(n, 'marcado', 'marcados')}
            </span>
            {action('Concluir', Check, conclude, { disabled: toConclude === 0 })}
            {action('Editar', Pencil, edit)}
            {action('Copiar', Copy, copy)}
            {action('Apagar', Trash2, () => undoable(removeAll(entries), (rows) => count(rows, 'anotação apagada', 'anotações apagadas')), { danger: true })}
          </div>
        </div>,
        document.body,
      )}
      {editing && <GroupSheet page={page} entries={entries} all={all} onClose={() => setEditing(false)} onDone={onClear} />}
    </>
  )
}

const TYPES: { value: EntryType; label: string }[] = [
  { value: 'task', label: 'Tarefa' },
  { value: 'event', label: 'Evento' },
  { value: 'note', label: 'Nota' },
]

const CHIP = 'flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition'
const chip = (on: boolean) => cx(CHIP, on ? 'border-accent-ink bg-accent/15 text-ink' : 'border-line text-ink-2 hover:bg-surface-2')

/** Several bullets edited at once: the kind and the signifiers they all take, and the page they all go to. */
function GroupSheet({ page, entries, all, onClose, onDone }: { page: JournalPage; entries: Entry[]; all: Entry[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const today = useToday()
  const settings = useSettings()
  const collections = useLiveQuery(async () => indexOrder(await db.collections.toArray(), false), [])
  const same = entries.every((e) => e.type === entries[0].type) ? entries[0].type : undefined
  const [type, setType] = useState<EntryType | undefined>(same)
  const [marks, setMarks] = useState<Record<string, boolean>>({})
  const [day, setDay] = useState(shiftDay(today, 1))
  const going = migrating(entries, all).length
  const allHave = (symbol: string) => entries.every((e) => entryMarks(e).includes(symbol))
  const changed = (type !== undefined && type !== same) || Object.keys(marks).length > 0

  const save = () =>
    void editAll(entries, { type, marks }).then((before) => {
      onDone()
      if (before.length > 0)
        toast({ message: count(before.length, 'bullet alterado', 'bullets alterados'), action: { label: 'Desfazer', onClick: () => void putBack(before) } })
    })
  const go = (to: JournalPage) =>
    void migrateAll(entries, all, to).then((n) => {
      feedback('type')
      onDone()
      toast({ message: count(n, 'bullet migrado', 'bullets migrados') })
    })
  const month = monthOf(today)

  return (
    <Modal open title={`Editar ${entries.length} bullets`} onClose={onClose}>
      <p className="mb-1.5 text-sm font-medium text-ink-2">Tipo</p>
      <div role="radiogroup" aria-label="Tipo" className="flex flex-wrap gap-1.5">
        {TYPES.map(({ value, label }) => (
          <button key={value} type="button" role="radio" aria-checked={type === value} onClick={() => setType(value)} className={chip(type === value)}>
            <span className="text-accent-ink">
              <Sign shape={signShape(value, 'open')} className="size-5!" />
            </span>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-3 mb-1.5 text-sm font-medium text-ink-2">Sinais</p>
      <div className="flex flex-wrap gap-1.5">
        {signifiersOf(settings).map(({ symbol, meaning }) => {
          const on = marks[symbol] ?? allHave(symbol)
          return (
            <button key={symbol} type="button" aria-pressed={on} onClick={() => setMarks((now) => ({ ...now, [symbol]: !on }))} className={chip(on)}>
              <span className="font-semibold text-accent-ink">{symbol}</span>
              {meaning}
            </button>
          )
        })}
      </div>
      <Button variant="primary" className="mt-4 w-full" disabled={!changed} onClick={save}>
        <ListChecks size={16} /> Salvar em todos
      </Button>

      {going > 0 && (
        <div className="mt-5 space-y-2 border-t border-line pt-4">
          <p className="text-sm font-medium text-ink-2">{going === entries.length ? 'Migrar todos para' : `Migrar ${count(going, 'aberto', 'abertos')} para`}</p>
          <div className="flex flex-wrap gap-2">
            {!(page.log === 'daily' && page.date === today) && (
              <Button size="sm" onClick={() => go({ log: 'daily', date: today })}>
                Hoje
              </Button>
            )}
            <Button size="sm" onClick={() => go({ log: 'daily', date: shiftDay(today, 1) })}>
              Amanhã
            </Button>
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (day) go({ log: 'daily', date: day })
            }}
          >
            <div className="min-w-0 flex-1">
              <Field label="Um dia">
                <TextInput type="date" value={day} onChange={(event) => setDay(event.target.value)} />
              </Field>
            </div>
            <Button type="submit" disabled={!day}>
              Migrar
            </Button>
          </form>
          <Select value="" onChange={(event) => event.target.value && go({ log: 'monthly', month: event.target.value })} aria-label="Migrar para um mês">
            <option value="">Um mês…</option>
            {Array.from({ length: 13 }, (_, i) => shiftMonth(month, i)).map((m, i) => (
              <option key={m} value={m}>
                {i === 0 ? `Este mês (${monthLabel(m)})` : monthLabel(m)}
              </option>
            ))}
          </Select>
          {(collections?.length ?? 0) > 0 && (
            <Select value="" onChange={(event) => event.target.value && go({ log: 'collection', collection: event.target.value })} aria-label="Migrar para uma coleção">
              <option value="">Uma coleção…</option>
              {collections
                ?.filter((c) => !(page.log === 'collection' && page.collection === c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
            </Select>
          )}
        </div>
      )}
    </Modal>
  )
}
