import { ArrowDown, ArrowUp, Check, Clock, CornerDownLeft, ListIndentDecrease, ListIndentIncrease, Mic, Paperclip, Plus, Bold, Italic, Underline } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useToast } from '../../components/Toast'
import { cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { Attachment, EntryType } from '../../db/types'
import { AttachmentChips } from '../attachments/AttachmentChips'
import { AttachSheet, ATTACH_TABS, type AttachTab } from '../attachments/AttachSheet'
// With the extension: on a disk that ignores case (Windows), '../attachments/Dictation' finds dictation.ts first.
import { Dictation } from '../attachments/Dictation.tsx'
import { canRecord } from '../attachments/recorder'
import { addPhoto } from '../attachments/store'
import { feedback } from '../../lib/haptics'
import { onKeyboardDown } from '../../lib/keyboard'
import { leadingSigns, nextType, parseQuick, type QuickEntry } from './logic'
import { Formatted } from './Formatted'
import { hasTags } from './tags'
import { hasInline } from './inline'
import { extraSymbols, signifiersOf } from './marks'
import { MarkSlot, SignifierPicker } from './MarkControls'
import { Sign, signShape } from './Sign'

const TYPE_NAME: Record<EntryType, string> = { task: 'tarefa', event: 'evento', note: 'nota' }
const TYPES: EntryType[] = ['task', 'event', 'note']

/** Takes the keyboard from a line that has it. */
function letGo(line: HTMLElement | null): void {
  if (line?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
}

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
 * above the keyboard. Enter keeps what's written (a bullet opened on the page then opens a new line
 * under it); so does leaving the line, by a tap outside it or by putting the phone's keyboard down. Esc leaves.
 * Each of these leaves at once; only a line that loses the keyboard some other way waits a moment to see
 * whether it comes back.
 */
export function LineEditor({
  start,
  depth,
  editing,
  placeholder = 'Anotar…',
  autoFocus,
  moves,
  where,
  away,
  onSubmit,
  onSubmitMany,
  onClose,
  onLeave,
  onAttachNow,
  focusTick,
  focusType,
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
  /** The next line is out of its place (the end of the page, at its first level). */
  away?: boolean
  onSubmit: (quick: QuickEntry) => void
  /** Several lines at once, in order (dictated): without it, the dictation button isn't there. */
  onSubmitMany?: (quicks: QuickEntry[]) => void
  /** Editing: the line was left (`keep`: with what it says now, which has no words when it was left blank,
   * or without it, for Esc; `next`: by Enter, so a new line opens under it). */
  onClose?: (quick: QuickEntry | undefined, keep: boolean, next?: boolean) => void
  /** The next line was left, so it can go back to its place (`wrote`: what was on it is a bullet by then). */
  onLeave?: (wrote: boolean) => void
  /** Editing: what is attached while editing goes on the bullet at once (an image pasted). */
  onAttachNow?: (attachment: Attachment) => void
  /** Each time it changes, the line takes the keyboard (a bullet above was left with Enter)… */
  focusTick?: number
  /** …as this kind of bullet, when it isn't a task (a new note after a note). */
  focusType?: EntryType
}) {
  const settings = useSettings()
  const toast = useToast()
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
  // The attachments' sheet, open at one of its tabs.
  const [attaching, setAttaching] = useState<AttachTab>()
  const [dictating, setDictating] = useState(false)
  const attachingNow = useRef(false)
  const choosingNow = useRef(false)
  choosingNow.current = choosing
  const dictatingNow = useRef(false)
  dictatingNow.current = dictating
  const [focused, setFocused] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  // A move asked from the keyboard or the bar: the line comes back to the keyboard where it lands.
  const moving = useRef(false)
  // The line was written with Enter (not the ✓): an opened bullet then opens a new line under it.
  const byEnter = useRef(false)
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined)
  const stay = () => {
    clearTimeout(leaving.current)
    leaving.current = undefined
  }
  const formatted = hasInline(text) || hasTags(text)
  // The next empty line shows a + until something is written on it (or a kind is picked): then its sign.
  const blank = !editing && !text && !kindTaken && attach.length === 0
  // The field is as tall as its text (a copy of it under the field sets the height, a whole line of the
  // grid at a time, growing and shrinking back as it wraps); while writing, the caret stays in sight.
  useLayoutEffect(() => {
    if (document.activeElement === input.current) form.current?.scrollIntoView({ block: 'nearest' })
  }, [text, picked, attach.length])

  // Asked to take the keyboard (the bullet above was left with Enter).
  const asked = useRef({ focusType, text })
  asked.current = { focusType, text }
  useEffect(() => {
    if (!focusTick) return
    const { focusType, text } = asked.current
    if (focusType && focusType !== 'task' && !text) {
      setPicked(focusType)
      setKindTaken(true)
    }
    input.current?.focus({ preventScroll: true })
    form.current?.scrollIntoView({ block: 'nearest' })
  }, [focusTick])

  // The text only: the signs live in their squares. A time typed in the new line ("9h reunião") is read.
  // A line with nothing written but something attached is a bullet too (the attachment is its text). A
  // bullet opened on the page and left with nothing written says so with no words: the page deletes it.
  const words = parseQuick(text, picked, extra, { signs: false, time: !editing }) ?? (attach.length > 0 || editing ? { type: picked, text: '' } : undefined)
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

  const empty = !text.trim() && attach.length === 0
  /** The next line, written: it becomes a bullet and the field is empty again. */
  const write = () => {
    if (!quick) return
    feedback('add')
    onSubmit(quick)
    setText('')
    setTime('')
    setMarks([])
    setAttach([])
    setKindTaken(false)
  }
  const current = useRef({ quick, onClose, onLeave, write })
  current.current = { quick, onClose, onLeave, write }
  // Esc on the next empty line: it goes back to its place without writing what it says.
  const cancelled = useRef(false)
  /** The line was left: what it says is kept, as it is. */
  const left = () => {
    stay()
    const { quick, onClose, onLeave, write } = current.current
    if (editing) return onClose?.(quick, true)
    const writes = !cancelled.current && !!quick
    cancelled.current = false
    if (writes) write()
    onLeave?.(writes)
  }
  const leftNow = useRef(left)
  leftNow.current = left
  // Gone from the page before the wait was over (another screen, another day): kept all the same.
  useEffect(() => () => void (leaving.current !== undefined && leftNow.current()), [])

  function change(written: string) {
    // One bullet is one line: a line break (pasted) becomes a space.
    const value = written.replace(/\r?\n/g, ' ')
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

  // An image on the clipboard (a screenshot, a copied picture) pasted on the line is attached to it, as
  // a photo of the attachments. Text on the clipboard is pasted as text, as always.
  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const images = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
    if (images.length === 0 || event.clipboardData.getData('text/plain').trim()) return
    event.preventDefault()
    for (const image of images) {
      // A screenshot comes as "image.png": it gets a name that says what it is.
      const file = /^image\.\w+$/i.test(image.name) || !image.name ? new File([image], `Imagem colada.${image.type.split('/')[1] ?? 'png'}`, { type: image.type }) : image
      addPhoto(file)
        .then((media) => {
          const attachment = { kind: 'media' as const, id: media.id }
          feedback('add')
          if (editing) {
            onAttachNow?.(attachment)
            toast({ message: 'Imagem anexada' })
          } else setAttach((now) => [...now, attachment])
        })
        .catch((error: unknown) => toast({ message: error instanceof Error ? error.message : 'Não deu para colar a imagem' }))
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (editing) {
      stay()
      return onClose?.(quick, true, byEnter.current)
    }
    if (quick) return write()
    // Enter on the next line with nothing on it, out of its place: there is nothing to write, so it is left.
    if (away && empty) {
      letGo(form.current)
      left()
    }
  }

  function cycle() {
    // On the + the first tap shows the sign it will take; the next ones go through the kinds.
    pick(blank ? picked : nextType(picked))
  }

  function pick(type: EntryType) {
    feedback('type')
    setPicked(type)
    setKindTaken(true)
  }

  /** The + of the bar: attach something (at that tab of the sheet), or dictate. */
  function add(what: AttachTab | 'dictate') {
    attachingNow.current = true
    if (what === 'dictate') setDictating(true)
    else setAttaching(what)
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

  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return
    // Enter writes the line (the field only wraps, it takes no line breaks).
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      byEnter.current = true
      form.current?.requestSubmit()
      byEnter.current = false
      return
    }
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
        stay()
        onClose?.(undefined, false)
      } else {
        cancelled.current = true
        letGo(form.current)
        left()
      }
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

  // The keyboard put down (its own arrow, or the phone's back) leaves the line: the browser alone keeps the
  // field as it was.
  useEffect(() => {
    if (!focused) return
    return onKeyboardDown(() => {
      if (document.activeElement !== input.current || attachingNow.current) return
      letGo(form.current)
      leftNow.current()
    })
  }, [focused])

  // So does a tap anywhere outside it. The sheets the line opens, and the bar above the keyboard, are still
  // the line's. On a computer the press takes the keyboard from the line before the click comes: the line is
  // then waiting to see whether it is left, and the click says it is.
  useEffect(() => {
    const tapped = (event: MouseEvent) => {
      const target = event.target as Element | null
      if (!target || form.current?.contains(target) || target.closest('[data-line-bar], [role="dialog"]')) return
      if (!form.current?.contains(document.activeElement) && leaving.current === undefined) return
      if (choosingNow.current || dictatingNow.current || attachingNow.current) return
      letGo(form.current)
      leftNow.current()
    }
    document.addEventListener('click', tapped, true)
    return () => document.removeEventListener('click', tapped, true)
  }, [])

  return (
    <form
      ref={form}
      onSubmit={submit}
      onFocus={() => {
        stay()
        cancelled.current = false
        setFocused(true)
      }}
      onBlur={(event) => {
        if (form.current?.contains(event.relatedTarget as Node | null)) return
        setFocused(false)
        // Leaving the line keeps what it says (the next line, with something written, becomes a bullet and goes
        // back to the end of the page; left blank, or with Esc, it only goes back). Not when the line only moved
        // (it comes back to the keyboard), nor while something of it is open (the signifiers, an attachment):
        // the keyboard gone without Esc, a tap outside or the keyboard put down waits to see which it was.
        stay()
        leaving.current = setTimeout(() => {
          leaving.current = undefined
          if (moving.current || choosingNow.current || dictatingNow.current || attachingNow.current || form.current?.contains(document.activeElement)) return
          leftNow.current()
        }, 400)
      }}
      className={cx(
        'g-line relative flex items-start',
        // Kept clear of the moves bar (and its options) at the bottom when it scrolls into sight, and, on the
        // computer, of the page's title and the week strip over the top.
        'scroll-mt-2 scroll-mb-24 lg:scroll-mt-[calc(var(--page-head,env(safe-area-inset-top))+6.5rem)] lg:scroll-mb-40',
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
        // The next empty line shows a faint +, as faint as its "Anotar…"; once written on, the sign it
        // takes, grey until the bullet is written. An open bullet keeps its color.
        className={cx(
          'g-cell flex items-center justify-center rounded-md hover:bg-surface-2 active:bg-surface-2',
          editing ? 'text-accent-ink' : blank ? 'text-muted/55' : 'text-muted',
        )}
      >
        {blank ? <Plus size={16} strokeWidth={2.25} aria-hidden /> : <Sign shape={signShape(picked, 'open')} />}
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
      {/* With attachments, the field is as wide as its words and they come right after it. */}
      <span className={cx('relative grid min-w-0', attach.length > 0 ? 'min-w-[3ch]' : 'flex-1')}>
        {/* The same text, unseen, under the field: it sets the field's height, so the field grows and
            shrinks with what's written. */}
        <span aria-hidden className="g-line invisible col-start-1 row-start-1 block min-w-0 text-base wrap-break-word whitespace-pre-wrap">
          {text || (attach.length > 0 && !editing ? (picked === 'event' ? 'Evento…' : placeholder) : '')}{' '}
        </span>
        {formatted && (
          <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="g-line block text-base wrap-break-word whitespace-pre-wrap text-ink">
              <Formatted text={text} marks />
            </span>
          </span>
        )}
        <textarea
          ref={input}
          rows={1}
          value={text}
          onChange={(event) => change(event.target.value)}
          onKeyDown={keys}
          onPaste={paste}
          placeholder={editing ? undefined : picked === 'event' ? 'Evento…' : placeholder}
          aria-label={editing ? 'Texto da anotação' : 'Nova anotação'}
          enterKeyHint="done"
          autoComplete="off"
          autoFocus={autoFocus}
          data-swipe-through=""
          className={cx(
            'g-line relative col-start-1 row-start-1 block h-full min-w-0 resize-none overflow-hidden bg-transparent p-0 text-base wrap-break-word whitespace-pre-wrap outline-none placeholder:text-muted/55',
            formatted ? 'text-transparent caret-[var(--ink)] selection:bg-accent/30' : 'text-ink',
            // A line to write on: the underline shows only while writing, and the grid stays as it is.
            'focus:shadow-[inset_0_-1.5px_0_var(--accent-ink)]',
          )}
        />
      </span>
      {attach.length > 0 && (
        <>
          <AttachmentChips attach={attach} onRemove={(index) => setAttach((now) => now.filter((_, i) => i !== index))} className="mx-1 h-(--g) shrink-0 flex-nowrap" />
          {/* The rest of the line still writes on it. */}
          <span aria-hidden className="h-(--g) flex-1" onClick={() => input.current?.focus()} />
        </>
      )}
      {!editing && (
        <button
          type="button"
          aria-label="Anexar"
          title="Anexar link, dia, coleção, foto, áudio ou desenho"
          // The tap mustn't take the keyboard from the line.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => add('media')}
          // On the phone it is in the + of the bar above the keyboard.
          className={cx('g-cell flex items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink', 'max-lg:hidden')}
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
          onClick={() => add('dictate')}
          className={cx('g-cell flex items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink', 'max-lg:hidden')}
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
          start={attaching}
          onAttach={(attachment) => setAttach((now) => [...now, attachment])}
          onClose={() => {
            attachingNow.current = false
            setAttaching(undefined)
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
      {focused &&
        createPortal(
          <MovesBar
            moves={moves}
            onMove={move}
            onFormat={wrap}
            type={picked}
            onType={pick}
            onAdd={editing ? undefined : add}
            canDictate={!editing && !!onSubmitMany && canRecord()}
          />,
          document.body,
        )}
    </form>
  )
}

/**
 * Above the phone's keyboard while a line is being written: first the kind of bullet (a tap opens the
 * kinds above the bar), then the moves Tab, Shift+Tab, Page Up and Page Down make on a computer, the
 * formatting, and at the end a + that opens what can be added to the line (an attachment, or dictating).
 * Tapping them leaves the keyboard up (the field keeps it).
 */
function MovesBar({
  moves,
  onMove,
  onFormat,
  type,
  onType,
  onAdd,
  canDictate,
}: {
  moves: LineMoves
  onMove: (go: (() => void) | undefined) => void
  onFormat: (symbol: string) => void
  type: EntryType
  onType: (type: EntryType) => void
  /** Unset for a bullet that exists (its attachments are in its sheet). */
  onAdd?: (what: AttachTab | 'dictate') => void
  canDictate: boolean
}) {
  const [open, setOpen] = useState<'type' | 'add'>()
  // The tap mustn't take the keyboard from the line.
  const keep = {
    onPointerDown: (event: { preventDefault: () => void }) => event.preventDefault(),
    onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
  }
  const button = (label: string, go: (() => void) | undefined, icon: ReactNode, run: (go: (() => void) | undefined) => void = onMove, active = false) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={!go}
      aria-expanded={active || undefined}
      {...keep}
      onClick={() => run(go)}
      className={cx(
        'flex h-11 min-w-0 flex-1 items-center justify-center rounded-lg text-ink-2 active:bg-surface-2 disabled:opacity-35',
        active && 'bg-surface-2 text-ink',
      )}
    >
      {icon}
    </button>
  )
  const toggle = (which: 'type' | 'add') => setOpen((now) => (now === which ? undefined : which))
  // The options open over the page, above the bar: the line being written moves up to stay in sight.
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.closest('form')?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(frame)
  }, [open])
  const option = (key: string, label: string, icon: ReactNode, onClick: () => void, selected = false) => (
    <button
      key={key}
      type="button"
      {...keep}
      onClick={onClick}
      aria-pressed={selected || undefined}
      className={cx(
        'flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center text-[11px] leading-tight text-ink-2 active:bg-surface-2',
        selected && 'bg-accent/15 text-accent-ink',
      )}
    >
      {icon}
      {label}
    </button>
  )
  return (
    <div data-line-bar="" className="fixed inset-x-0 bottom-0 z-50 lg:hidden">
      {open && (
        <div
          role="group"
          aria-label={open === 'type' ? 'Tipo da anotação' : 'Adicionar à anotação'}
          className="grid grid-cols-3 gap-1 rounded-t-2xl border-t border-line bg-surface px-3 pt-2 pb-2 shadow-lg"
          style={open === 'add' ? { gridTemplateColumns: `repeat(${ATTACH_TABS.length + (canDictate ? 1 : 0)}, minmax(0, 1fr))` } : undefined}
        >
          {open === 'type'
            ? TYPES.map((value) =>
                option(
                  value,
                  TYPE_NAME[value][0].toUpperCase() + TYPE_NAME[value].slice(1),
                  <span className="text-accent-ink">
                    <Sign shape={signShape(value, 'open')} className="size-5!" />
                  </span>,
                  () => {
                    onType(value)
                    setOpen(undefined)
                  },
                  value === type,
                ),
              )
            : [
                ...ATTACH_TABS.map(([tab, name, Icon]) =>
                  option(tab, name, <Icon size={20} />, () => {
                    setOpen(undefined)
                    onAdd?.(tab)
                  }),
                ),
                ...(canDictate
                  ? [
                      option('dictate', 'Ditar', <Mic size={20} />, () => {
                        setOpen(undefined)
                        onAdd?.('dictate')
                      }),
                    ]
                  : []),
              ]}
        </div>
      )}
      <div
        role="toolbar"
        aria-label="Escrever a linha"
        className="flex gap-0.5 border-t border-line bg-plane/95 px-1.5 pt-1 pb-[max(env(safe-area-inset-bottom),0.25rem)] backdrop-blur"
      >
        {button(
          `Tipo: ${TYPE_NAME[type]}`,
          () => toggle('type'),
          <span className="text-accent-ink">
            <Sign shape={signShape(type, 'open')} className="size-5!" />
          </span>,
          (go) => go?.(),
          open === 'type',
        )}
        <span className="my-2 w-px shrink-0 bg-line" aria-hidden />
        {button('Recuar', moves.outdent, <ListIndentDecrease size={19} />)}
        {button('Avançar', moves.indent, <ListIndentIncrease size={19} />)}
        {button('Subir', moves.up, <ArrowUp size={19} />)}
        {button('Descer', moves.down, <ArrowDown size={19} />)}
        <span className="my-2 w-px shrink-0 bg-line" aria-hidden />
        {button('Negrito', () => onFormat('**'), <Bold size={19} />, (go) => go?.())}
        {button('Itálico', () => onFormat('*'), <Italic size={19} />, (go) => go?.())}
        {button('Sublinhar', () => onFormat('__'), <Underline size={19} />, (go) => go?.())}
        {onAdd && (
          <>
            <span className="my-2 w-px shrink-0 bg-line" aria-hidden />
            {button('Adicionar', () => toggle('add'), <Plus size={20} />, (go) => go?.(), open === 'add')}
          </>
        )}
      </div>
    </div>
  )
}
