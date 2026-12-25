import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ReactNode } from 'react'
import { Modal } from '../../components/Modal'
import { TextInput, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Entry } from '../../db/types'
import { shiftDay } from '../../lib/dates'
import { feedback } from '../../lib/haptics'
import { monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { indexOrder } from '../collections/store'
import type { JournalPage } from './logic'
import { isStruck, Sign, signShape, type SignShape } from './Sign'
import { moveFromTrash } from '../trash/store'
import { migrate, setStatus } from './store'

type Step = 'main' | 'month' | 'day' | 'collection'

/**
 * What a tap on a bullet's sign offers, each with the sign it leaves: × concluir, riscado cancelar (a task
 * or an event), > amanhã, > um mês, > um dia, < uma coleção. Opened in place of checking it off at once.
 */
export function SignActions({ entry, fromTrash, onClose }: { entry: Entry; fromTrash?: boolean; onClose: () => void }) {
  const today = useToday()
  const [step, setStep] = useState<Step>('main')
  const [day, setDay] = useState(shiftDay(today, 1))
  const collections = useLiveQuery(async () => indexOrder(await db.collections.toArray()).filter((c) => !c.archived), [])
  const open = entry.status === 'open'
  const closed = entry.status === 'done' || entry.status === 'cancelled'
  const movable = fromTrash || open

  const act = (run: () => Promise<unknown>, kind: 'done' | 'type' = 'type') => () => {
    feedback(kind)
    void run().then(onClose)
  }
  // From the trash the bullet itself moves to the page (there's nothing to leave marked behind).
  const go = (to: JournalPage) => act(() => (fromTrash ? moveFromTrash(entry.id, to) : migrate(entry.id, to)))

  const title = step === 'month' ? 'Migrar para o mês' : step === 'day' ? 'Migrar para o dia' : step === 'collection' ? 'Migrar para a coleção' : 'O que fazer'
  return (
    <Modal open title={title} onClose={onClose}>
      {entry.text && <p className="mb-3 truncate text-sm text-ink-2">{entry.text}</p>}
      {step === 'main' && (
        <ul className="space-y-1.5">
          {fromTrash && <Row shape="migrated" label="Migrar para hoje" onClick={go({ log: 'daily', date: today })} />}
          {!fromTrash && entry.type !== 'note' && open && <Row shape="done" label="Concluir" onClick={act(() => setStatus(entry.id, 'done'), 'done')} />}
          {!fromTrash && entry.type !== 'note' && open && (
            <Row shape={signShape(entry.type, 'cancelled')} label="Cancelar" onClick={act(() => setStatus(entry.id, 'cancelled'))} />
          )}
          {!fromTrash && closed && <Row shape={entry.type === 'event' ? 'event' : 'task'} label="Reabrir" onClick={act(() => setStatus(entry.id, 'open'))} />}
          {movable && (
            <>
              <Row shape="migrated" label="Migrar para amanhã" onClick={go({ log: 'daily', date: shiftDay(today, 1) })} />
              <Row shape="migrated" label="Migrar para o mês" more onClick={() => setStep('month')} />
              <Row shape="migrated" label="Migrar para um dia" more onClick={() => setStep('day')} />
              <Row shape="scheduled" label="Migrar para uma coleção" more onClick={() => setStep('collection')} />
            </>
          )}
          {!fromTrash && !open && !closed && <p className="text-sm text-ink-2">Já foi migrada.</p>}
        </ul>
      )}
      {step === 'month' && (
        <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto">
          {Array.from({ length: 13 }, (_, i) => shiftMonth(monthOf(today), i)).map((month, i) => (
            <Row key={month} shape="migrated" label={i === 0 ? `Este mês (${monthLabel(month)})` : monthLabel(month)} onClick={go({ log: 'monthly', month })} />
          ))}
        </ul>
      )}
      {step === 'day' && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (day) go({ log: 'daily', date: day })()
          }}
        >
          <TextInput type="date" value={day} onChange={(event) => setDay(event.target.value)} aria-label="Dia" className="min-w-0 flex-1" autoFocus />
          <button type="submit" disabled={!day} className="rounded-xl bg-accent px-4 font-medium text-on-accent disabled:opacity-40">
            Migrar
          </button>
        </form>
      )}
      {step === 'collection' && (
        <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto">
          {collections?.length === 0 && <p className="text-sm text-ink-2">Ainda não há coleções.</p>}
          {collections
            ?.filter((c) => !(entry.log === 'collection' && entry.collection === c.id))
            .map((c) => <Row key={c.id} shape="scheduled" label={c.title} onClick={go({ log: 'collection', collection: c.id })} />)}
        </ul>
      )}
      {step !== 'main' && (
        <button type="button" onClick={() => setStep('main')} className="mt-3 text-sm text-ink-2 underline">
          Voltar
        </button>
      )}
    </Modal>
  )
}

/** One choice, as the signifiers' list draws them: the sign it leaves, then what it does. */
function Row({ shape, label, more, onClick }: { shape: SignShape; label: ReactNode; more?: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cx('flex w-full items-center gap-3 rounded-xl border border-line px-3 py-2 text-left transition hover:bg-surface-2')}
      >
        <span className="text-accent-ink">
          <Sign shape={shape} />
        </span>
        <span className={cx('flex-1', isStruck(shape) && 'line-through')}>{label}</span>
        {more && <span aria-hidden className="text-muted">›</span>}
      </button>
    </li>
  )
}
