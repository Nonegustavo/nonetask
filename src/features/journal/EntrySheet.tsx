import { ArrowDown, ArrowUp, Check, Copy, CornerDownRight, CornerUpLeft, Paperclip, Trash2, Undo2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Modal } from '../../components/Modal'
import { useRemoveWithUndo } from '../../components/SwipeToDelete'
import { useToast } from '../../components/Toast'
import { Button, Field, Select, Switch, TextInput, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { db } from '../../db/schema'
import type { Entry, EntryType } from '../../db/types'
import { formatDay, shiftDay } from '../../lib/dates'
import { monthLabel, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { futureMonths, LOG_LABEL, quickText, type JournalPage, type QuickEntry } from './logic'
import { entryMarks, signifiersOf } from './marks'
import { Sign, signShape } from './Sign'
import { RepeatField } from './RepeatField'
import { AttachmentChips } from '../attachments/AttachmentChips'
import { AttachSheet } from '../attachments/AttachSheet'
import { attachTo, detach } from '../attachments/store'
import { copyBullet } from './copyPage'
import { editEntry, editSeries, indentEntry, migrate, nudgeEntry, outdentEntry, putBack, removeFromSeries, setEntryOptions, setStatus, type SeriesScope } from './store'
import { reminderSetting } from '../reminders/native'
import { aheadLabel } from '../reminders/plan'

/** The leads a bullet's reminder can have, in minutes before its time. */
const LEADS = [0, 5, 10, 15, 30, 60, 120, 1440]

const beforeLabel = (minutes: number): string => (minutes === 0 ? 'na hora' : `${aheadLabel(minutes)} antes`)

/** Whether a bullet can still be carried to another page: an open task, or an event the future log kept. */
export const canMigrate = (entry: Entry): boolean =>
  entry.status === 'open' && (entry.type === 'task' || (entry.type === 'event' && entry.log !== 'daily'))

/** Where a bullet sits, in words: "segunda, 14 de dezembro", "dezembro de 2026". */
export const whereLabel = (entry: Entry): string =>
  entry.log === 'daily' && entry.date
    ? formatDay(entry.date)
    : entry.log === 'collection'
      ? 'Numa coleção'
      : `${LOG_LABEL[entry.log]}: ${monthLabel(entry.month ?? '')}`

/**
 * One bullet up close: change what it says, check it off, carry it on, move it in the tree, delete it.
 * `draft` is what it was changed to on the page, for a bullet that repeats: the sheet opens asking which
 * of its days take the change.
 */
export function EntrySheet({ page, entry, draft, onClose }: { page: JournalPage; entry: Entry; draft?: QuickEntry; onClose: () => void }) {
  const settings = useSettings()
  const signifiers = signifiersOf(settings)
  // The kind has its own choice and the time its own field: the text holds only the words.
  const [type, setType] = useState<EntryType>(draft?.type ?? entry.type)
  const [text, setText] = useState(draft?.text ?? entry.text)
  const [time, setTime] = useState(draft ? (draft.time ?? '') : (entry.time ?? ''))
  const [marks, setMarks] = useState(() => entryMarks(draft ?? entry))
  const words = text.trim()
  const others = marks.filter((m) => m !== '*' && m !== '!')
  const quick: QuickEntry | undefined = words
    ? {
        type,
        text: words,
        ...(type !== 'note' && time && { time }),
        ...(marks.includes('*') && { priority: true }),
        ...(marks.includes('!') && { inspiration: true }),
        ...(others.length && { marks: others }),
      }
    : undefined
  const removeWithUndo = useRemoveWithUndo()
  const toast = useToast()
  // A bullet of a repeating series asks which of its days go.
  const inSeries = !!entry.seriesId || !!entry.repeat
  // Which question about the series is open: what to delete, or what to change.
  const [asking, setAsking] = useState<'remove' | 'edit' | undefined>(draft ? 'edit' : undefined)
  const [attaching, setAttaching] = useState(false)
  const removeSeries = useRemoveSeries(entry.id, onClose)
  const changed = quick !== undefined && quickText(quick) !== quickText(entry)
  const editInSeries = (scope: SeriesScope) => {
    if (!quick) return
    void editSeries(entry.id, quick, scope).then((rows) => {
      onClose()
      if (rows.length > 0) toast({ message: SERIES_EDITED[scope], action: { label: 'Desfazer', onClick: () => void putBack(rows) } })
    })
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!quick || !changed) return onClose()
    // A bullet that repeats asks which of its days change, as deleting one does.
    if (inSeries) return setAsking('edit')
    void editEntry(entry.id, quick)
    onClose()
  }

  const act = (work: () => Promise<unknown>) => () => void work().then(onClose)
  const kind = type

  return (
    <Modal open title={entry.type === 'task' ? 'Tarefa' : entry.type === 'event' ? 'Evento' : 'Nota'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <div className="flex gap-2">
          {kind !== 'note' && (
            <Field label="Hora">
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                aria-label="Hora"
                className="h-11 w-28 rounded-[10px] border border-line bg-plane px-2 font-display text-base tabular-nums text-ink outline-none focus:border-accent-ink focus:ring-2 focus:ring-accent/30"
              />
            </Field>
          )}
          <div className="min-w-0 flex-1">
            <Field label="Texto">
              <TextInput value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" />
            </Field>
          </div>
        </div>
        <div role="radiogroup" aria-label="Tipo" className="flex gap-1.5">
          {TYPES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={type === value}
              onClick={() => setType(value)}
              className={cx(
                'flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition',
                type === value ? 'border-accent-ink bg-accent/15 text-ink' : 'border-line text-ink-2 hover:bg-surface-2',
              )}
            >
              <span className="text-accent-ink">
                <Sign shape={signShape(value, 'open')} className="size-5!" />
              </span>
              {label}
            </button>
          ))}
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-2">Sinais</p>
          <div className="flex flex-wrap gap-1.5">
            {signifiers.map(({ symbol, meaning }) => {
              const active = marks.includes(symbol)
              return (
                <button
                  key={symbol}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMarks((now) => (active ? now.filter((m) => m !== symbol) : [...now, symbol]))}
                  className={cx(
                    'flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition',
                    active ? 'border-accent-ink bg-accent/15 text-ink' : 'border-line text-ink-2 hover:bg-surface-2',
                  )}
                >
                  <span className="font-semibold text-accent-ink">{symbol}</span>
                  {meaning}
                </button>
              )
            })}
          </div>
        </div>
        {entry.log === 'daily' && <RepeatField entry={entry} />}
        {entry.log === 'daily' && kind !== 'note' && time && (
          <Field label="Avisar">
            <Select
              value={entry.remindBefore ?? ''}
              onChange={(event) =>
                void setEntryOptions(entry.id, { remindBefore: event.target.value === '' ? null : Number(event.target.value) })
              }
            >
              <option value="">Como nos Ajustes ({beforeLabel(reminderSetting(settings.reminders).before)})</option>
              {LEADS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {beforeLabel(minutes)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {entry.log === 'daily' && (
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink">No futuro e no calendário</p>
              <p className="text-xs text-muted">
                {inSeries ? 'Vale para todos os dias da repetição. ' : ''}Desligado, some do Futuro e dos pontos da semana e do mês, mas fica na
                página do dia.
              </p>
            </div>
            <Switch
              label="No futuro e no calendário"
              checked={!entry.offCalendar}
              onChange={(on) => void setEntryOptions(entry.id, { offCalendar: !on })}
            />
          </div>
        )}
        {changed && asking !== 'edit' && (
          <Button type="submit" variant="primary" className="w-full">
            Salvar
          </Button>
        )}
        {asking === 'edit' && (
          <SeriesQuestion label="Alterar a repetição" lead="Esta anotação se repete. Alterar:" onPick={editInSeries} onCancel={() => setAsking(undefined)} />
        )}
      </form>

      <div className="mt-3">
        <p className="mb-1.5 text-sm font-medium text-ink-2">Anexos</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {entry.attach && entry.attach.length > 0 && <AttachmentChips attach={entry.attach} onRemove={(index) => void detach(entry.id, index)} />}
          <Button size="sm" variant="ghost" onClick={() => setAttaching(true)}>
            <Paperclip size={16} /> Anexar
          </Button>
        </div>
      </div>
      {attaching && <AttachSheet onAttach={(attachment) => void attachTo(entry.id, attachment)} onClose={() => setAttaching(false)} />}

      {entry.migrationCount > 0 && (
        <p className="mt-3 text-sm text-ink-2">
          Já foi levada para frente {entry.migrationCount} {entry.migrationCount === 1 ? 'vez' : 'vezes'}.
        </p>
      )}

      {/* A task or an event: done, dropped (struck through) or open again. Carried to another page, a task says so. */}
      {(entry.type === 'task' || (entry.type === 'event' && (entry.status === 'open' || entry.status === 'done' || entry.status === 'cancelled'))) && (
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
        <Button size="sm" variant="ghost" onClick={act(() => nudgeEntry(page, entry.id, -1))}>
          <ArrowUp size={16} /> Subir
        </Button>
        <Button size="sm" variant="ghost" onClick={act(() => nudgeEntry(page, entry.id, 1))}>
          <ArrowDown size={16} /> Descer
        </Button>
        <Button size="sm" variant="ghost" onClick={act(() => indentEntry(page, entry.id))}>
          <CornerDownRight size={16} /> Avançar
        </Button>
        <Button size="sm" variant="ghost" onClick={act(() => outdentEntry(page, entry.id))}>
          <CornerUpLeft size={16} /> Recuar
        </Button>
        {/* The bullet and every bullet under it, as text to paste anywhere. */}
        <Button size="sm" variant="ghost" onClick={() => void copyBullet(page, entry.id).then((ok) => toast({ message: ok ? 'Bullet copiado' : 'Não deu para copiar' }))}>
          <Copy size={16} /> Copiar
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-critical"
          aria-expanded={inSeries ? asking === 'remove' : undefined}
          onClick={() => {
            if (inSeries) return setAsking((now) => (now === 'remove' ? undefined : 'remove'))
            removeWithUndo(db.entries, entry.id, 'Anotação apagada')
            onClose()
          }}
        >
          <Trash2 size={16} /> Apagar
        </Button>
      </div>
      {asking === 'remove' && (
        <SeriesQuestion label="Apagar a repetição" lead="Esta anotação se repete. Apagar:" danger onPick={removeSeries} onCancel={() => setAsking(undefined)} />
      )}
    </Modal>
  )
}

const TYPES: { value: EntryType; label: string }[] = [
  { value: 'task', label: 'Tarefa' },
  { value: 'event', label: 'Evento' },
  { value: 'note', label: 'Nota' },
]

/** Deletes the days of a repeating bullet that the answer takes, and offers to undo it. */
function useRemoveSeries(id: string, onDone: () => void) {
  const toast = useToast()
  return (scope: SeriesScope) =>
    void removeFromSeries(id, scope).then((rows) => {
      onDone()
      if (rows.length > 0) toast({ message: SERIES_DONE[scope], action: { label: 'Desfazer', onClick: () => void putBack(rows) } })
    })
}

/**
 * A bullet that repeats, left with nothing written on the page: which of its days go. Cancelling keeps it
 * as it was.
 */
export function RemoveSeriesSheet({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const removeSeries = useRemoveSeries(entry.id, onClose)
  return (
    <Modal open title="Apagar a anotação" onClose={onClose}>
      <SeriesQuestion label="Apagar a repetição" lead="Ela ficou em branco e se repete. Apagar:" danger bare onPick={removeSeries} onCancel={onClose} />
    </Modal>
  )
}

/** Which days of a repeating bullet a change or a deletion takes. */
function SeriesQuestion({
  label,
  lead,
  danger,
  bare,
  onPick,
  onCancel,
}: {
  label: string
  lead: string
  danger?: boolean
  /** Alone in its sheet: without the frame that sets it apart from the rest of a sheet. */
  bare?: boolean
  onPick: (scope: SeriesScope) => void
  onCancel: () => void
}) {
  return (
    <div role="group" aria-label={label} className={cx('space-y-2', !bare && 'mt-3 rounded-xl border border-line p-3')}>
      <p className="text-sm font-medium text-ink">{lead}</p>
      <div className="flex flex-col gap-2">
        <Button size="sm" onClick={() => onPick('one')}>
          Só este dia
        </Button>
        <Button size="sm" onClick={() => onPick('following')}>
          Este e os seguintes
        </Button>
        <Button size="sm" className={cx(danger && 'text-critical')} onClick={() => onPick('all')}>
          Todos, antes e depois
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

const SERIES_EDITED: Record<SeriesScope, string> = {
  one: 'Alterada só neste dia',
  following: 'Alterada deste dia em diante',
  all: 'Alterada em todos os dias',
}

const SERIES_DONE: Record<SeriesScope, string> = {
  one: 'Apagada só neste dia',
  following: 'Apagada deste dia em diante',
  all: 'Repetição apagada',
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
          {/* Short enough for a phone to show it whole: "Levar para" above and "Agendar" beside say the rest. */}
          <option value="">Um mês à frente…</option>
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
