import { Clock, CornerDownLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { EntryType } from '../../db/types'
import { feedback } from '../../lib/haptics'
import { nextType, parseQuick, stripTypeSign, type JournalPage } from './logic'
import { extraSymbols, signifiersOf } from './marks'
import { MarkSlot, SignifierPicker } from './MarkControls'
import { Sign, signShape } from './Sign'
import { addEntry } from './store'

const TYPE_NAME: Record<EntryType, string> = { task: 'tarefa', event: 'evento', note: 'nota' }

/**
 * The page's next empty line, for rapid logging: the kind of bullet sits in its square before the
 * text, and tapping it goes tarefa → evento → nota. Typing a sign ("o ", "- ") works too and shows
 * there. An event gets a time field of its own, before the text, which opens the phone's clock. The
 * square before the sign takes signifiers (* !), as on the bullets above. What's written goes to the
 * end of the page; the line stays open, so a few bullets in a row need no tap between them.
 */
export function QuickAdd({
  page,
  placeholder = 'Anotar…',
  autoFocus,
}: {
  page: JournalPage
  placeholder?: string
  autoFocus?: boolean
}) {
  const settings = useSettings()
  const extra = extraSymbols(signifiersOf(settings))
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<EntryType>('task')
  const [time, setTime] = useState('')
  const [marks, setMarks] = useState<string[]>([])
  const [choosing, setChoosing] = useState(false)
  const quick = parseQuick(text, picked, extra)
  // A sign typed in the line wins over the one picked; with nothing typed yet, the picked one shows.
  const shown = parseQuick(`${text} x`, picked, extra)?.type ?? picked

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!quick) return
    feedback('add')
    const typedMarks = [...(quick.priority ? ['*'] : []), ...(quick.inspiration ? ['!'] : []), ...(quick.marks ?? [])]
    const all = [...new Set([...marks, ...typedMarks])]
    const others = all.filter((m) => m !== '*' && m !== '!')
    void addEntry(page, {
      type: quick.type,
      text: quick.text,
      ...(all.includes('*') && { priority: true }),
      ...(all.includes('!') && { inspiration: true }),
      ...(others.length && { marks: others }),
      // The field wins over a time typed in the text.
      ...((shown === 'event' && time) || quick.time ? { time: (shown === 'event' && time) || quick.time } : {}),
    })
    setText('')
    setTime('')
    setMarks([])
  }

  function cycle() {
    feedback('type')
    setPicked(nextType(shown))
    setText((current) => stripTypeSign(current, extra))
  }

  return (
    <form onSubmit={submit} className="g-line relative flex items-start">
      <MarkSlot marks={marks} depth={0} label="a próxima anotação" onClick={() => setChoosing(true)} />
      <button
        type="button"
        onClick={cycle}
        aria-label={`Tipo: ${TYPE_NAME[shown]}. Tocar para mudar.`}
        title={`Tipo: ${TYPE_NAME[shown]}`}
        className="g-cell rounded-md text-accent-ink hover:bg-surface-2 active:bg-surface-2"
      >
        <Sign shape={signShape(shown, 'open')} />
      </button>
      {shown === 'event' && (
        // The phone's own clock opens on a tap: the field covers the chip, invisible.
        <label
          className={cx(
            'relative mr-1.5 flex h-(--g) shrink-0 items-center gap-1 rounded-md px-1.5 text-sm tabular-nums',
            time ? 'text-ink' : 'text-muted',
            'bg-surface-2/70 focus-within:shadow-[inset_0_-1.5px_0_var(--accent-ink)]',
          )}
        >
          {!time && <Clock size={14} aria-hidden />}
          {time || 'hora'}
          <input
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            aria-label="Hora do evento"
            data-swipe-through=""
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      )}
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={shown === 'event' ? 'Evento…' : placeholder}
        aria-label="Nova anotação"
        enterKeyHint="done"
        autoComplete="off"
        autoFocus={autoFocus}
        data-swipe-through=""
        className={cx(
          'g-line h-(--g) min-w-0 flex-1 bg-transparent p-0 text-base text-ink outline-none placeholder:text-muted',
          // A line to write on: the underline shows only while writing, and the grid stays as it is.
          'focus:shadow-[inset_0_-1.5px_0_var(--accent-ink)]',
        )}
      />
      <button
        type="submit"
        disabled={!quick}
        aria-label="Anotar"
        className="g-cell flex items-center justify-center rounded-md text-accent-ink hover:bg-surface-2 disabled:invisible"
      >
        <CornerDownLeft size={18} />
      </button>
      {choosing && (
        <SignifierPicker
          label={text.trim() || 'Para a próxima anotação'}
          selected={marks}
          onToggle={(symbol, on) => setMarks((now) => (on ? [...now.filter((m) => m !== symbol), symbol] : now.filter((m) => m !== symbol)))}
          onClose={() => setChoosing(false)}
        />
      )}
    </form>
  )
}
