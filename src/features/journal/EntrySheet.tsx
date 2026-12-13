import { Check, CornerDownRight, CornerUpLeft, Trash2, Undo2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Modal } from '../../components/Modal'
import { useRemoveWithUndo } from '../../components/SwipeToDelete'
import { Button, Field, Select, TextInput } from '../../components/ui'
import { db } from '../../db/schema'
import type { Entry } from '../../db/types'
import { formatDay, shiftDay } from '../../lib/dates'
import { monthLabel, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { futureMonths, LOG_LABEL, parseQuick, quickText, type JournalPage } from './logic'
import { editEntry, indentEntry, migrate, outdentEntry, setStatus } from './store'

/** Whether a bullet can still be carried to another page: an open task, or an event the future log kept. */
export const canMigrate = (entry: Entry): boolean =>
  entry.status === 'open' && (entry.type === 'task' || (entry.type === 'event' && entry.log === 'future'))

/** Where a bullet sits, in words: "segunda, 14 de dezembro", "dezembro de 2026". */
export const whereLabel = (entry: Entry): string =>
  entry.log === 'daily' && entry.date ? formatDay(entry.date) : `${LOG_LABEL[entry.log]}: ${monthLabel(entry.month ?? '')}`

/** One bullet up close: change what it says, check it off, carry it on, move it in the tree, delete it. */
export function EntrySheet({ page, entry, onClose }: { page: JournalPage; entry: Entry; onClose: () => void }) {
  const [text, setText] = useState(() => quickText(entry))
  const quick = parseQuick(text)
  const removeWithUndo = useRemoveWithUndo()
  const changed = quick !== undefined && text.trim() !== quickText(entry)

  function save(event: FormEvent) {
    event.preventDefault()
    if (quick && changed) void editEntry(entry.id, quick)
    onClose()
  }

  const act = (work: () => Promise<unknown>) => () => void work().then(onClose)

  return (
    <Modal open title={entry.type === 'task' ? 'Tarefa' : entry.type === 'event' ? 'Evento' : 'Nota'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Texto" hint="Comece com o para evento, - para nota, * para importante, ! para ideia.">
          <TextInput value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" />
        </Field>
        {changed && (
          <Button type="submit" variant="primary" className="w-full">
            Salvar
          </Button>
        )}
      </form>

      {entry.migrationCount > 0 && (
        <p className="mt-3 text-sm text-ink-2">
          Já foi levada para frente {entry.migrationCount} {entry.migrationCount === 1 ? 'vez' : 'vezes'}.
        </p>
      )}

      {entry.type === 'task' && (
        <div className="mt-4 flex flex-wrap gap-2">
          {entry.status === 'open' ? (
            <>
              <Button size="sm" onClick={act(() => setStatus(entry.id, 'done'))}>
                <Check size={16} /> Concluir
              </Button>
              <Button size="sm" onClick={act(() => setStatus(entry.id, 'cancelled'))}>
                <X size={16} /> Riscar
              </Button>
            </>
          ) : entry.status === 'done' || entry.status === 'cancelled' ? (
            <Button size="sm" onClick={act(() => setStatus(entry.id, 'open'))}>
              <Undo2 size={16} /> Reabrir
            </Button>
          ) : (
            <p className="text-sm text-ink-2">{entry.status === 'migrated' ? 'Foi levada para outra página.' : 'Foi agendada para um mês à frente.'}</p>
          )}
        </div>
      )}

      {canMigrate(entry) && <MigrateActions entry={entry} onDone={onClose} />}

      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        <Button size="sm" variant="ghost" onClick={act(() => indentEntry(page, entry.id))}>
          <CornerDownRight size={16} /> Avançar
        </Button>
        <Button size="sm" variant="ghost" onClick={act(() => outdentEntry(page, entry.id))}>
          <CornerUpLeft size={16} /> Recuar
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-critical"
          onClick={() => {
            removeWithUndo(db.entries, entry.id, 'Anotação apagada')
            onClose()
          }}
        >
          <Trash2 size={16} /> Apagar
        </Button>
      </div>
    </Modal>
  )
}

/** The pages a bullet can go to: today, tomorrow, this month's list, or a month ahead. */
export function MigrateActions({ entry, onDone }: { entry: Entry; onDone?: () => void }) {
  const today = useToday()
  const month = monthOf(today)
  const [later, setLater] = useState('')
  const go = (to: JournalPage) => () => void migrate(entry.id, to).then(() => onDone?.())
  const onToday = entry.log === 'daily' && entry.date === today
  const onMonth = entry.log === 'monthly' && entry.month === month

  return (
    <div className="mt-4">
      <p className="mb-2 text-sm font-medium text-ink-2">Levar para</p>
      <div className="flex flex-wrap gap-2">
        {!onToday && (
          <Button size="sm" onClick={go({ log: 'daily', date: today })}>
            Hoje
          </Button>
        )}
        <Button size="sm" onClick={go({ log: 'daily', date: shiftDay(today, 1) })}>
          Amanhã
        </Button>
        {!onMonth && (
          <Button size="sm" onClick={go({ log: 'monthly', month })}>
            Este mês
          </Button>
        )}
      </div>
      <div className="mt-2 flex gap-2">
        <Select value={later} onChange={(event) => setLater(event.target.value)} aria-label="Mês à frente">
          <option value="">Agendar para um mês à frente…</option>
          {futureMonths(month).map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </Select>
        <Button size="sm" className="h-11" disabled={!later} onClick={go({ log: 'future', month: later })}>
          Agendar
        </Button>
      </div>
    </div>
  )
}
