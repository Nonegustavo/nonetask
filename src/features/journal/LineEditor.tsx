import { ArrowDown, ArrowUp, Check, Clock, CornerDownLeft, ListIndentDecrease, ListIndentIncrease, Mic, Paperclip, Bold, Italic, Underline } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { Attachment, EntryType } from '../../db/types'
import { AttachmentChips } from '../attachments/AttachmentChips'
import { AttachSheet } from '../attachments/AttachSheet'
import { Dictation } from '../attachments/Dictation'
import { canRecord } from '../attachments/recorder'
import { feedback } from '../../lib/haptics'
import { leadingSigns, nextType, parseQuick, type QuickEntry } from './logic'
import { Formatted } from './Formatted'
import { hasTags } from './tags'
import { hasInline } from './inline'
import { extraSymbols, signifiersOf } from './marks'
import { MarkSlot, SignifierPicker } from './MarkControls'
import { Sign, signShape } from './Sign'

const TYPE_NAME: Record<EntryType, string> = { task: 'tarefa', event: 'evento', note: 'nota' }

/** What the line starts with: the kind in its square, the words, the event's time and the signifiers. */
export interface LineStart {
  type: EntryType
  text: string
  time?: string
  marks: string[]
}

/** Where the line can go while it's being written: each one missing when it can't. */
export interface LineMoves {
  indent?: () => void
  outdent?: () => void
  up?: () => void
  down?: () => void
}

/**
 * A line of the page being written: the next empty line, or a bullet opened by a tap on its text. The
 * kind of bullet sits in its square before the text, and tapping it goes tarefa → evento → nota; a sign
 * typed at the start ("- ", "o ", "* ") goes to its square too and leaves the text. An event gets a time
 * field of its own, before the text. The square before the sign takes signifiers (* !), as on the bullets.
 *
 * Tab puts the line one square in (under the one above), Shift+Tab one square out, Page Down and Page
 * Up move it a line down or up. On the phone, while the line is being written, the same four moves sit
 * above the keyboard. Enter keeps what's written; Esc leaves.
 */
export function LineEditor({
  start,
  depth,
  editing,
  placeholder = 'Anotar…',
  autoFocus,
  moves,
  where,
  onSubmit,
  onSubmitMany,
  onClose,
}: {
  start: LineStart
  depth: number
  /** A bullet that already exists, opened on the page (not the next empty line). */
  editing?: boolean
  placeholder?: string
  autoFocus?: boolean
  moves: LineMoves
  /** Where the line is now: when it changes after a move, the line keeps the keyboard. */
  where: string
  onSubmit: (quick: QuickEntry) => void
  /** Several lines at once, in order (dictated): without it, the dictation button isn't there. */
  onSubmitMany?: (quicks: QuickEntry[]) => void
  /** Editing: the line was left (`keep`: with what it says now, or without it, for Esc). */
  onClose?: (quick: QuickEntry | undefined, keep: boolean) => void
}) {
  const settings = useSettings()
  const extra = extraSymbols(signifiersOf(settings))
  const [text, setText] = useState(start.text)
  const [picked, setPicked] = useState<EntryType>(start.type)
  const [time, setTime] = useState(start.time ?? '')
  const [marks, setMarks] = useState<string[]>(start.marks)
  // A bullet that exists already has its kind; a new line takes the first sign of kind typed at its start.
  const [kindTaken, setKindTaken] = useState(!!editing)
  const [choosing, setChoosing] = useState(false)
  // What the next line carries attached, until it is written.
  const [attach, setAttach] = useState<Attachment[]>([])
  const [attaching, setAttaching] = useState(false)
  const [dictating, setDictating] = useState(false)
  const attachingNow = useRef(false)
  const [focused, setFocused] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  // A move asked from the keyboard or the bar: the line comes back to the keyboard where it lands.
  const moving = useRef(false)
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined)
  const mirror = useRef<HTMLSpanElement>(null)
  const formatted = hasInline(text) || hasTags(text)
  // The copy under the field follows it when a long line scrolls sideways.
  const follow = () => {
    if (mirror.current && input.current) mirror.current.style.transform = `translateX(${-input.current.scrollLeft}px)`
  }
  useLayoutEffect(follow, [text, formatted])

  // The text only: the signs live in their squares. A time typed in the new line ("9h reunião") is read.
  // A line with nothing written but something attached is a bullet too (the attachment is its text).
  const words = parseQuick(text, picked, extra, { signs: false, time: !editing }) ?? (attach.length > 0 ? { type: picked, text: '' } : undefined)
  const quick: QuickEntry | undefined = words && {
    ...words,
    ...(attach.length > 0 && { attach }),
    type: picked,
    ...(marks.includes('*') && { priority: true }),
    ...(marks.includes('!') && { inspiration: true }),
    ...(marks.some((m) => m !== '*' && m !== '!') && { marks: marks.filter((m) => m !== '*' && m !== '!') }),
    // The field wins over a time typed in the text; a note keeps no time.
    ...(picked === 'note'
      ? {}
      : (picked === 'event' && time) || words.time || (editing && time)
        ? { time: (picked === 'event' && time) || words.time || time }
        : {}),
  }

  const current = useRef({ quick, onClose })
  current.current = { quick, onClose }
  useEffect(() => () => clearTimeout(leaving.current), [])

  function change(value: string) {
    // Signs typed at the start go to their squares, once they're whole ("- "): not when the line already
    // starts with signs it keeps (an existing "o pneu" stays a note that starts with o).
    const lead = leadingSigns(text, extra, !kindTaken) ? undefined : leadingSigns(value, extra, !kindTaken)
    if (!lead) return setText(value)
    if (lead.type) {
      feedback('type')
      setPicked(lead.type)
      setKindTaken(true)
    }
    if (lead.marks.length) setMarks((now) => [...new Set([...now, ...lead.marks])])
    setText(lead.rest)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (editing) {
      clearTimeout(leaving.current)
      return onClose?.(quick, true)
    }
    if (!quick) return
    feedback('add')
    onSubmit(quick)
    setText('')
    setTime('')
    setMarks([])
    setAttach([])
    setKindTaken(false)
  }

  function cycle() {
    feedback('type')
    setPicked(nextType(picked))
    setKindTaken(true)
  }

  const move = (go: (() => void) | undefined) => {
    if (!go) return
    moving.current = true
    go()
    input.current?.focus({ preventScroll: true })
  }

  /** Puts the selection (or the caret) between the symbols of a formatting: ** negrito, * itálico, __ sublinhado. */
  function wrap(symbol: string) {
    const field = input.current
    if (!field) return
    const from = field.selectionStart ?? text.length
    const to = field.selectionEnd ?? from
    setText(text.slice(0, from) + symbol + text.slice(from, to) + symbol + text.slice(to))
    requestAnimationFrame(() => {
      field.focus({ preventScroll: true })
      field.setSelectionRange(from + symbol.length, to + symbol.length)
    })
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    // Ctrl+B, Ctrl+I, Ctrl+U on the computer (Cmd on a Mac).
    const format = (event.ctrlKey || event.metaKey) && !event.altKey && { b: '**', i: '*', u: '__' }[event.key.toLowerCase()]
    if (format) {
      event.preventDefault()
      return wrap(format)
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      move(event.shiftKey ? moves.outdent : moves.indent)
    } else if (event.key === 'PageDown') {
      event.preventDefault()
      move(moves.down)
    } else if (event.key === 'PageUp') {
      event.preventDefault()
      move(moves.up)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (editing) {
        clearTimeout(leaving.current)
        onClose?.(undefined, false)
      } else input.current?.blur()
    }
  }

  // After a move the line is drawn somewhere else on the page, which can take the keyboard from it: it
  // takes it back.
  useLayoutEffect(() => {
    if (!moving.current) return
    moving.current = false
    if (document.activeElement !== input.current) input.current?.focus({ preventScroll: true })
    form.current?.scrollIntoView({ block: 'nearest' })
  }, [where])

  // The phone's keyboard takes the bottom of the screen: the line being written stays in sight above it
  // (and above the moves bar).
  useEffect(() => {
    if (!focused) return
    const show = () => form.current?.scrollIntoView({ block: 'nearest' })
    const soon = setTimeout(show, 350)
    window.visualViewport?.addEventListener('resize', show)
    return () => {
      clearTimeout(soon)
      window.visualViewport?.removeEventListener('resize', show)
    }
  }, [focused])

  return (
    <form
      ref={form}
      onSubmit={submit}
      onFocus={() => {
        clearTimeout(leaving.current)
        setFocused(true)
      }}
      onBlur={(event) => {
        if (form.current?.contains(event.relatedTarget as Node | null)) return
        setFocused(false)
        if (!editing) return
        // Leaving a bullet keeps what it says. Not when the line only moved (it comes back to the
        // keyboard), nor while the signifiers are being picked.
        clearTimeout(leaving.current)
        leaving.current = setTimeout(() => {
          if (moving.current || choosing || attachingNow.current || form.current?.contains(document.activeElement)) return
          current.current.onClose?.(current.current.quick, true)
        }, 400)
      }}
      className={cx(
        'g-line relative flex items-start',
        // Kept clear of the week strip at the top and of the moves bar at the bottom when it scrolls into sight.
        'scroll-mt-[calc(env(safe-area-inset-top)+6.5rem)] scroll-mb-20',
        editing && 'rounded-md bg-surface-2/60',
      )}
      style={{ paddingLeft: `calc(var(--g) * ${depth})` }}
    >
      <MarkSlot marks={marks} depth={depth} label={text.trim() || 'a próxima anotação'} onClick={() => setChoosing(true)} />
      <button
        type="button"
        onClick={cycle}
        aria-label={`Tipo: ${TYPE_NAME[picked]}. Tocar para mudar.`}
        title={`Tipo: ${TYPE_NAME[picked]}`}
        // The next empty line's sign stays grey until the bullet is written; an open bullet keeps its color.
        className={cx('g-cell rounded-md hover:bg-surface-2 active:bg-surface-2', editing ? 'text-accent-ink' : 'text-muted')}
      >
        <Sign shape={signShape(picked, 'open')} />
      </button>
      {picked === 'event' && (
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
      {/* With formatting (**negrito**, *itálico*, __sublinhado__), the field's own letters turn clear and a copy
          under them shows the formatting with its symbols still there, faint; the caret and the selection
          stay the field's. */}
      <span className="relative flex min-w-0 flex-1">
        {formatted && (
          <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <span ref={mirror} className="g-line block h-(--g) text-base whitespace-pre text-ink">
              <Formatted text={text} marks />
            </span>
          </span>
        )}
        <input
          ref={input}
          value={text}
          onChange={(event) => change(event.target.value)}
          onKeyDown={keys}
          placeholder={editing ? undefined : picked === 'event' ? 'Evento…' : placeholder}
          aria-label={editing ? 'Texto da anotação' : 'Nova anotação'}
          enterKeyHint="done"
          autoComplete="off"
          autoFocus={autoFocus}
          data-swipe-through=""
          onScroll={follow}
          onSelect={follow}
          onKeyUp={follow}
          className={cx(
            'g-line relative h-(--g) min-w-0 flex-1 bg-transparent p-0 text-base outline-none placeholder:text-muted',
            formatted ? 'text-transparent caret-[var(--ink)] selection:bg-accent/30' : 'text-ink',
            // A line to write on: the underline shows only while writing, and the grid stays as it is.
            'focus:shadow-[inset_0_-1.5px_0_var(--accent-ink)]',
          )}
        />
      </span>
      {attach.length > 0 && (
        <AttachmentChips attach={attach} onRemove={(index) => setAttach((now) => now.filter((_, i) => i !== index))} className="mr-1 h-(--g) shrink-0 flex-nowrap" />
      )}
      {!editing && (
        <button
          type="button"
          aria-label="Anexar"
          title="Anexar link, dia, coleção, foto, áudio ou desenho"
          // The tap mustn't take the keyboard from the line.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            attachingNow.current = true
            setAttaching(true)
          }}
          className={cx('g-cell flex items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink', !focused && !attach.length && 'max-lg:hidden')}
        >
          <Paperclip size={16} />
        </button>
      )}
      {!editing && onSubmitMany && canRecord() && (
        <button
          type="button"
          aria-label="Ditar"
          title="Ditar: o que for falado vira anotações"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            attachingNow.current = true
            setDictating(true)
          }}
          className={cx('g-cell flex items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink', !focused && !attach.length && 'max-lg:hidden')}
        >
          <Mic size={16} />
        </button>
      )}
      <button
        type="submit"
        disabled={!editing && !quick}
        aria-label={editing ? 'Pronto' : 'Anotar'}
        className="g-cell flex items-center justify-center rounded-md text-accent-ink hover:bg-surface-2 disabled:invisible"
      >
        {editing ? <Check size={18} /> : <CornerDownLeft size={18} />}
      </button>
      {choosing && (
        <SignifierPicker
          label={text.trim() || 'Para a próxima anotação'}
          selected={marks}
          onToggle={(symbol, on) => setMarks((now) => (on ? [...now.filter((m) => m !== symbol), symbol] : now.filter((m) => m !== symbol)))}
          onClose={() => {
            setChoosing(false)
            input.current?.focus({ preventScroll: true })
          }}
        />
      )}
      {attaching && (
        <AttachSheet
          onAttach={(attachment) => setAttach((now) => [...now, attachment])}
          onClose={() => {
            attachingNow.current = false
            setAttaching(false)
            input.current?.focus({ preventScroll: true })
          }}
        />
      )}
      {dictating && (
        <Dictation
          onDone={(lines, audio) => {
            const extraAttach = [...attach, ...(audio ? [{ kind: 'media' as const, id: audio.id }] : [])]
            const quicks: QuickEntry[] = (lines.length ? lines : ['']).map((line, index) => ({
              type: picked,
              text: line,
              ...(index === 0 && extraAttach.length > 0 && { attach: extraAttach }),
            }))
            feedback('add')
            onSubmitMany?.(quicks)
            setAttach([])
            attachingNow.current = false
            setDictating(false)
          }}
          onClose={() => {
            attachingNow.current = false
            setDictating(false)
            input.current?.focus({ preventScroll: true })
          }}
        />
      )}
      {focused && createPortal(<MovesBar moves={moves} onMove={move} onFormat={wrap} />, document.body)}
    </form>
  )
}

/**
 * Above the phone's keyboard while a line is being written: the moves Tab, Shift+Tab, Page Up and Page
 * Down make on a computer. Tapping them leaves the keyboard up (the field keeps it).
 */
function MovesBar({ moves, onMove, onFormat }: { moves: LineMoves; onMove: (go: (() => void) | undefined) => void; onFormat: (symbol: string) => void }) {
  const button = (label: string, go: (() => void) | undefined, icon: ReactNode, run: (go: (() => void) | undefined) => void = onMove) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={!go}
      // The tap mustn't take the keyboard from the line.
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => run(go)}
      className="flex h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] text-ink-2 active:bg-surface-2 disabled:opacity-35"
    >
      {icon}
      <span>{label}</span>
    </button>
  )
  return (
    <div
      role="toolbar"
      aria-label="Mover a linha"
      className="fixed inset-x-0 bottom-0 z-50 flex gap-1 border-t border-line bg-plane/95 px-2 pt-1 pb-[max(env(safe-area-inset-bottom),0.25rem)] backdrop-blur lg:hidden"
    >
      {button('Recuar', moves.outdent, <ListIndentDecrease size={19} />)}
      {button('Avançar', moves.indent, <ListIndentIncrease size={19} />)}
      {button('Subir', moves.up, <ArrowUp size={19} />)}
      {button('Descer', moves.down, <ArrowDown size={19} />)}
      <span className="my-2 w-px shrink-0 bg-line" aria-hidden />
      {button('Negrito', () => onFormat('**'), <Bold size={19} />, (go) => go?.())}
      {button('Itálico', () => onFormat('*'), <Italic size={19} />, (go) => go?.())}
      {button('Sublinhar', () => onFormat('__'), <Underline size={19} />, (go) => go?.())}
    </div>
  )
}
