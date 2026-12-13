import { CornerDownLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { cx } from '../../components/ui'
import type { EntryType } from '../../db/types'
import { tapFeedback } from '../../lib/haptics'
import { nextType, parseQuick, stripTypeSign, type JournalPage } from './logic'
import { Sign, signShape } from './Sign'
import { addEntry } from './store'

const TYPE_NAME: Record<EntryType, string> = { task: 'tarefa', event: 'evento', note: 'nota' }

/**
 * The page's next empty line, for rapid logging: the kind of bullet sits in its square before the
 * text, and tapping it goes tarefa → evento → nota. Typing a sign ("o ", "- ") works too and shows
 * there. What's written goes to the end of the page; the line stays open, so a few bullets in a row
 * need no tap between them.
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
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<EntryType>('task')
  const quick = parseQuick(text, picked)
  // A sign typed in the line wins over the one picked; with nothing typed yet, the picked one shows.
  const shown = parseQuick(`${text} x`, picked)?.type ?? picked

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!quick) return
    tapFeedback()
    void addEntry(page, quick)
    setText('')
  }

  function cycle() {
    tapFeedback()
    setPicked(nextType(shown))
    setText((current) => stripTypeSign(current))
  }

  return (
    <form onSubmit={submit} className="g-line flex items-start">
      <button
        type="button"
        onClick={cycle}
        aria-label={`Tipo: ${TYPE_NAME[shown]}. Tocar para mudar.`}
        title={`Tipo: ${TYPE_NAME[shown]}`}
        className="g-cell rounded-md text-accent-ink hover:bg-surface-2 active:bg-surface-2"
      >
        <Sign shape={signShape(shown, 'open')} />
      </button>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label="Nova anotação"
        enterKeyHint="done"
        autoComplete="off"
        autoFocus={autoFocus}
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
    </form>
  )
}
