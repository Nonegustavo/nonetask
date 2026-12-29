import { ChevronRight, Repeat } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useNavigate } from 'react-router'
import { useGridSnap } from '../../components/gridSnap'
import { useRemoveWithUndo } from '../../components/SwipeToDelete'
import { SkeletonLines, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { db } from '../../db/schema'
import type { Entry, EntryType, Place } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { monthLabel } from '../../lib/months'
import { feedback } from '../../lib/haptics'
import type { Range } from '../../lib/ranges'
import { EntrySheet, RemoveSeriesSheet } from './EntrySheet'
import { LineEditor, type LineMoves } from './LineEditor'
import { byOrder, collapseLines, foldsOver, hideDoneLines, indent, insideCounts, isStale, pageKey, pageLines, quickText, withLine, writerPlace, writerRange, type JournalPage, type Line, type QuickEntry } from './logic'
import { entryMarks } from './marks'
import { MarkCell, MarkPicker } from './MarkControls'
import { SelectionBar, useSelection } from './Selection'
import { SignActions } from './SignActions'
import { AttachmentChips } from '../attachments/AttachmentChips'
import { attachTo } from '../attachments/store'
import { Formatted, Tinted } from './Formatted'
import { tagLink } from './tags'
import { Sign, signShape } from './Sign'
import { foundClass, useFound } from './found'
import { fullIndex, useReorder, type Dragging } from './reorder'
import { useFoldMotion } from './foldMotion'
import { useSwapMotion } from './swapMotion'
import { addEntry, addEntryAt, editEntry, editSeries, indentEntry, nudgeEntry, outdentEntry, reorderEntry, setCollapsed } from './store'

/** The next empty line of a page, where new bullets are written. */
export interface Adder {
  placeholder?: string
  autoFocus?: boolean
}

/**
 * Where the next empty line sits: after the line `after` (null: before the first one; undefined: at the
 * end of the page), hanging `depth` squares in.
 */
interface Writer {
  page: string
  after?: string | null
  depth: number
}


/**
 * A page's bullets, each under its parent, one row of the grid per line: the signifiers (* !) sit in
 * the square before the bullet's sign, the sign fills a square, each level of indent is a square more,
 * and the text starts on the next dot. Tapping the sign opens what can be done with the bullet (conclude, cancel, migrate); tapping the
 * text writes on the line right there; holding the line marks it, for others to be marked with a tap and dealt with
 * together (or, dragged, moves it). The square before the sign puts a signifier on it. With `adder`, the page's next empty line comes
 * after them, and it can be moved among them (Tab, Page Up, Page Down) to write a bullet anywhere.
 */
export function Bullets({
  page,
  entries,
  empty,
  adder,
  hideDone: hideDoneHere,
  line,
  lineStays,
}: {
  page: JournalPage
  entries: Entry[] | undefined
  empty?: string
  adder?: Adder
  /** Whether what's done is left off this page; without it, as the day pages have it (Ajustes). */
  hideDone?: boolean
  /** The bullet the page was opened at (from the search): it shows even when folded away or hidden, in the middle of the screen, tinted for a moment. */
  line?: string
  /** It goes on marked, as the one chosen in the search beside the page. */
  lineStays?: boolean
}) {
  const [sheet, setSheet] = useState<{ id: string; draft?: QuickEntry }>()
  const [editing, setEditing] = useState<string>()
  const [marking, setMarking] = useState<string>()
  const [acting, setActing] = useState<string>()
  // A bullet that repeats, left with nothing written: which of its days go is asked.
  const [removing, setRemoving] = useState<string>()
  const removeWithUndo = useRemoveWithUndo()
  const key = pageKey(page)
  const [writerState, setWriter] = useState<Writer>({ page: key, depth: 0 })
  // Bumped when a bullet opened on the page is left with Enter: the empty line, now under it, takes the
  // keyboard, as the same kind of bullet (a note after a note).
  const [writerFocus, setWriterFocus] = useState<{ tick: number; type?: EntryType }>({ tick: 0 })
  const writer: Writer = writerState.page === key ? writerState : { page: key, depth: 0 }
  const settings = useSettings()
  const { staleAfter } = settings
  const hideDone = hideDoneHere ?? settings.hideDone
  const titles = useLiveQuery(async () => new Map((await db.collections.toArray()).map((c) => [c.id, c.title])), [])
  const all = entries ? pageLines(entries) : []
  const unfolded = hideDone ? hideDoneLines(all, line) : all
  // The line asked for comes back from under a fold; folding it away again by hand puts it back there.
  const [asked, setAsked] = useState({ line, putAway: false })
  if (asked.line !== line) setAsked({ line, putAway: false })
  const cameBack = asked.putAway ? undefined : line
  // What hangs under a folded bullet is put away; the bullet shows how many.
  const lines = withLine(unfolded, collapseLines(unfolded), cameBack)
  const inside = insideCounts(unfolded)
  const selection = useSelection()
  const { list, dragging, start } = useReorder(
    lines,
    (id, index) => void reorderEntry(page, id, fullIndex(all, lines, id, index)),
    // Held and let go without moving: it is marked, and the next ones with a tap.
    (id) => {
      setEditing(undefined)
      selection.start(id)
    },
  )
  // The lines that change places with Avançar, Recuar, Subir and Descer glide there.
  const swap = useSwapMotion(list)
  // Folding and opening a bullet slide its lines shut and open.
  const folding = useFoldMotion(list)
  const toggleFold = (entry: Entry) => {
    if (entry.collapsed) return folding.open(() => void setCollapsed(entry.id, false))
    const from = lines.findIndex((l) => l.entry.id === entry.id)
    const under: string[] = []
    for (let i = from + 1; i < lines.length && lines[i].depth > lines[from].depth; i++) under.push(lines[i].entry.id)
    folding.fold(under, () => {
      if (line && under.includes(line)) setAsked({ line, putAway: true })
      void setCollapsed(entry.id, true)
    })
  }
  const tinted = useFound(line, !!line && lines.some((l) => l.entry.id === line), () =>
    list.current?.querySelector(`[data-entry-id="${CSS.escape(line ?? '')}"]`),
  )
  const gliding = (go: (() => void) | undefined) =>
    go &&
    (() => {
      swap()
      go()
    })
  // Where the empty line is among the lines shown. While the bullet just written isn't on the page yet,
  // it stays where it was.
  const lastAt = useRef(lines.length)
  let at = writer.after === undefined ? lines.length : writer.after === null ? 0 : lines.findIndex((l) => l.entry.id === writer.after) + 1
  if (writer.after && at === 0) at = Math.min(lastAt.current, lines.length)
  useEffect(() => {
    lastAt.current = at
  })
  // A bullet opened on the page that went away (deleted, hidden) closes.
  useEffect(() => {
    if (editing && entries && !lines.some((l) => l.entry.id === editing)) setEditing(undefined)
  }, [editing, entries, lines])

  // So does the marking, when none of the bullets marked is on the page any more.
  const { ids, clear: letGo } = selection
  const noneLeft = !!ids && !!entries && !lines.some((l) => ids.has(l.entry.id))
  useEffect(() => {
    if (noneLeft) letGo()
  }, [noneLeft, letGo])

  if (!entries) return <SkeletonLines lines={3} />
  const selected = sheet && entries.find((e) => e.id === sheet.id)
  const toMark = entries.find((e) => e.id === marking)
  const toAct = entries.find((e) => e.id === acting)
  const toRemove = entries.find((e) => e.id === removing)

  const place = writerPlace(lines, at, writer.depth)
  const range = writerRange(lines, at)
  // The empty line is out of its place: among the lines, or hanging under one.
  const away = at < lines.length || place.depth > 0
  const writerAfter = (spot: number): string | null | undefined => (spot >= lines.length ? undefined : spot === 0 ? null : lines[spot - 1].entry.id)
  const writerMoves: LineMoves = {
    indent: place.depth < range.most ? () => setWriter({ ...writer, depth: place.depth + 1 }) : undefined,
    outdent: place.depth > range.least ? () => setWriter({ ...writer, depth: place.depth - 1 }) : undefined,
    up: gliding(at > 0 ? () => setWriter({ page: key, after: writerAfter(at - 1), depth: place.depth }) : undefined),
    down: gliding(at < lines.length ? () => setWriter({ page: key, after: writerAfter(at + 1), depth: place.depth }) : undefined),
  }
  // Written under a folded bullet: it opens, so what was written shows.
  const unfoldHere = () => {
    for (const id of foldsOver(all, place.parentId, cameBack)) void setCollapsed(id, false)
  }
  const write = (quick: QuickEntry) => {
    unfoldHere()
    // At the end and at the top level: written at the end of the page, as always.
    if (writer.after === undefined && place.depth === 0) return void addEntry(page, quick)
    void addEntryAt(page, quick, place.parentId, place.afterId).then((row) => {
      // The empty line comes right after what was just written, as deep as it was.
      setWriter((now) => (now.page === key && now.after !== undefined ? { ...now, after: row.id, depth: place.depth } : now))
    })
  }
  // Dictated lines, in order, where the empty line is; it ends up after the last of them.
  const writeMany = async (quicks: QuickEntry[]) => {
    if (writer.after === undefined && place.depth === 0) {
      for (const quick of quicks) await addEntry(page, quick)
      return
    }
    unfoldHere()
    let afterId = place.afterId
    for (const quick of quicks) afterId = (await addEntryAt(page, quick, place.parentId, afterId)).id
    setWriter((now) => (now.page === key && now.after !== undefined ? { ...now, after: afterId, depth: place.depth } : now))
  }
  // Always the same element (by its key), wherever it sits among the lines, so what's being written
  // stays when it moves.
  const writerLine = adder && (
    <li key="writer" data-writer="">
      <LineEditor
        key={key}
        start={{ type: 'task', text: '', marks: [] }}
        depth={place.depth}
        placeholder={adder.placeholder}
        autoFocus={adder.autoFocus}
        moves={writerMoves}
        where={`${at}:${place.depth}`}
        away={away}
        onSubmit={write}
        onSubmitMany={(quicks) => void writeMany(quicks)}
        focusTick={writerFocus.tick}
        focusType={writerFocus.type}
        // Left: back to the end of the page, at its first level. With nothing written where it was, the lines
        // under it glide up to close the gap (a bullet written there takes the place instead).
        onLeave={(wrote) => {
          if (!wrote && at < lines.length) swap()
          setWriter((now) => (now.after === undefined && now.depth === 0 ? now : { page: key, depth: 0 }))
        }}
      />
    </li>
  )

  const editMoves = (entry: Entry): LineMoves => {
    const siblings = entries.filter((e) => !e.deleted && (e.parentId ?? undefined) === (entry.parentId ?? undefined)).sort(byOrder)
    const index = siblings.findIndex((e) => e.id === entry.id)
    const onPage = entries.some((e) => e.id === entry.parentId)
    return {
      indent: indent(entries, entry.id) ? () => void indentEntry(page, entry.id) : undefined,
      outdent: entry.parentId && onPage ? () => void outdentEntry(page, entry.id) : undefined,
      up: gliding(index > 0 ? () => void nudgeEntry(page, entry.id, -1) : undefined),
      down: gliding(index >= 0 && index < siblings.length - 1 ? () => void nudgeEntry(page, entry.id, 1) : undefined),
    }
  }
  const finishEdit = (entry: Entry, quick: QuickEntry | undefined, keep: boolean, next?: boolean, depth = 0) => {
    setEditing((now) => (now === entry.id ? undefined : now))
    const blank = keep && !!quick && !quick.text
    const repeating = !!entry.seriesId || !!entry.repeat
    // Left with nothing written: the bullet is deleted, with the undo (one that repeats asks which of its
    // days go). One that is only its attachments stays, without words.
    if (blank && !entry.attach?.length) {
      if (repeating) return setRemoving(entry.id)
      return removeWithUndo(db.entries, entry.id, 'Anotação apagada')
    }
    const changed = keep && quick && quickText(quick) !== quickText(entry)
    // A bullet that repeats asks which of its days change, in its detailed editing (which has nothing to ask
    // about a bullet left without words: only this day's loses them).
    if (changed && repeating && !blank) return setSheet({ id: entry.id, draft: quick })
    if (changed) void (repeating ? editSeries(entry.id, quick, 'one') : editEntry(entry.id, quick))
    // Left with Enter: a new bullet starts right under it, as deep as it is (or under it, when it has
    // bullets of its own shown).
    if (next && keep && adder) {
      setWriter({ page: key, after: entry.id, depth })
      setWriterFocus((now) => ({ tick: now.tick + 1, type: (quick ?? entry).type }))
    }
  }

  const rows: Line[] = lines
  const chosen = ids ? lines.filter((line) => ids.has(line.entry.id)).map((line) => line.entry) : []
  return (
    <>
      {lines.length === 0 && empty !== '' && <p className="g-line pl-(--g) text-muted">{empty ?? 'Nada anotado ainda.'}</p>}
      {(lines.length > 0 || writerLine) && (
        // Hold a line to lift it, then drag it up or down among the lines under the same parent.
        <ul ref={list} className="relative">
          {[...rows.flatMap(({ entry, depth }, i) => [
            ...(i === at && writerLine ? [writerLine] : []),
            editing === entry.id ? (
              <li key={entry.id} data-entry-id={entry.id}>
                <LineEditor
                  start={{ type: entry.type, text: entry.text, time: entry.time, marks: entryMarks(entry) }}
                  depth={depth}
                  editing
                  autoFocus
                  moves={editMoves(entry)}
                  where={`${i}:${depth}:${entry.parentId ?? ''}`}
                  onSubmit={() => undefined}
                  onClose={(quick, keep, next) => finishEdit(entry, quick, keep, next, depth)}
                  onAttachNow={(attachment) => void attachTo(entry.id, attachment)}
                />
              </li>
            ) : (
              <BulletRow
                key={entry.id}
                entry={entry}
                depth={depth}
                stale={isStale(entry, staleAfter)}
                movedTo={entry.movedTo && placeLabel(entry.movedTo, titles)}
                onEdit={() => setEditing(entry.id)}
                onDetails={() => setSheet({ id: entry.id })}
                onMark={() => setMarking(entry.id)}
                onSign={() => setActing(entry.id)}
                onHold={(event) => start(event, entry, depth)}
                inside={inside.get(entry.id)}
                onFold={() => toggleFold(entry)}
                lifted={dragging?.id === entry.id ? dragging : undefined}
                marked={ids?.has(entry.id)}
                onToggle={() => selection.toggle(entry.id)}
                found={entry.id === line ? foundClass(tinted, lineStays) : undefined}
              />
            ),
          ]),
            ...(at >= rows.length && writerLine ? [writerLine] : [])]}
          {dragging && (
            <li
              aria-hidden
              className="pointer-events-none absolute right-0 h-0.5 -translate-y-1/2 rounded-full bg-accent-ink"
              style={{ top: dragging.markY, left: `calc(var(--g) * ${dragging.depth})` }}
            />
          )}
        </ul>
      )}
      {chosen.length > 0 && (
        <>
          <SelectionBar page={page} entries={chosen} all={entries} onDetails={(id) => setSheet({ id })} onClear={letGo} />
          {/* On the computer the bar is over the end of the page: room for its last lines above it. */}
          <div aria-hidden className="h-[calc(var(--g)*3)] max-lg:hidden" />
        </>
      )}
      {selected && <EntrySheet page={page} entry={selected} draft={sheet.draft} onClose={() => setSheet(undefined)} />}
      {toMark && <MarkPicker entry={toMark} onClose={() => setMarking(undefined)} />}
      {toAct && <SignActions entry={toAct} onClose={() => setActing(undefined)} />}
      {toRemove && <RemoveSeriesSheet entry={toRemove} onClose={() => setRemoving(undefined)} />}
    </>
  )
}

/** The left of a line: as many squares as it hangs deep. */
export const indentStyle = (depth: number) => ({ paddingLeft: `calc(var(--g) * ${depth})` })

function BulletRow({
  entry,
  depth,
  stale,
  movedTo,
  onEdit,
  onDetails,
  onMark,
  onSign,
  onHold,
  inside,
  onFold,
  lifted,
  marked,
  onToggle,
  found,
}: {
  entry: Entry
  depth: number
  stale: boolean
  /** Where a migrated bullet went, in words. */
  movedTo?: string
  onEdit: () => void
  onDetails: () => void
  onMark: () => void
  onSign: () => void
  onHold: (event: PointerEvent<HTMLLIElement>) => void
  /** How many bullets hang under it (none: it can't fold). */
  inside?: number
  onFold: () => void
  lifted?: Dragging
  /** Whether it is among the bullets marked; undefined while none is being marked. */
  marked?: boolean
  onToggle: () => void
  /** The look of the line the page was opened at. */
  found?: string
}) {
  const closed = entry.status !== 'open'
  const cancelled = entry.status === 'cancelled'
  // A task or an event can be checked off; a note can't.
  const checkable = entry.type !== 'note' && (entry.status === 'open' || entry.status === 'done')
  const sign = <Sign shape={signShape(entry.type, entry.status)} />
  const { row, content } = useGridSnap<HTMLLIElement, HTMLButtonElement>()
  // The kind of the last press on the line: a finger's long press also makes a context menu.
  const pressedWith = useRef('')
  const navigate = useNavigate()
  return (
    <li
      ref={row}
      data-entry-id={entry.id}
      onPointerDown={(event) => {
        pressedWith.current = event.pointerType
        onHold(event)
      }}
      // The computer's right click opens the detailed editing (on the phone, hold the line and then Editar).
      onContextMenu={(event) => {
        const kind = (event.nativeEvent as globalThis.PointerEvent).pointerType || pressedWith.current
        if (kind === 'touch' || kind === 'pen') return
        event.preventDefault()
        onDetails()
      }}
      className={cx(
        'g-line relative flex items-start select-none [-webkit-touch-callout:none]',
        !lifted && found,
        lifted && 'z-10 rounded-md bg-surface-2 shadow-lg shadow-black/40 ring-1 light:shadow-black/10 ring-line',
      )}
      style={{ ...indentStyle(depth), ...(lifted && { transform: `translateY(${lifted.dy}px)` }) }}
    >
      {/* While bullets are being marked, a tap anywhere on the line puts it in or takes it out. */}
      {marked !== undefined && (
        <button
          type="button"
          aria-pressed={marked}
          aria-label={`Marcar: ${entry.text}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onToggle}
          className={cx('absolute inset-0 z-10 rounded-md transition', marked ? 'bg-accent/20 ring-1 ring-accent-ink/60 ring-inset' : 'hover:bg-ink/5')}
        />
      )}
      <MarkCell entry={entry} depth={depth} onClick={onMark} />
      {/* The sign opens what can be done with the bullet (conclude, cancel, migrate), each with its sign. */}
      <button
        type="button"
        aria-label={`Ações: ${entry.text}`}
        onClick={() => {
          feedback('type')
          onSign()
        }}
        className={cx(
          'g-cell rounded-md hover:bg-surface-2',
          closed ? 'text-muted' : entry.type === 'note' ? 'text-ink-2' : checkable ? 'text-accent-ink' : 'text-ink-2',
        )}
      >
        {sign}
      </button>
      {/* The words, and what is attached right after them, as part of the line (on the next row of
          the grid when the words take the whole width). A tap beside them writes on the line too. */}
      <span
        className="flex min-w-0 flex-1 flex-wrap items-start"
        onClick={(event) => {
          if (event.target === event.currentTarget) onEdit()
        }}
      >
      <button
        ref={content}
        type="button"
        onClick={(event) => {
          // A #tag on the line opens the search with it; the rest of the line writes on it.
          const tag = (event.target as HTMLElement).closest<HTMLElement>('[data-tag]')?.dataset.tag
          if (tag) navigate(tagLink(tag))
          else onEdit()
        }}
        className={cx('g-line min-w-0 rounded-md text-left hover:bg-surface-2', !entry.attach?.length && 'flex-1', closed && 'text-muted')}
      >
        <LineText entry={entry} struck={cancelled} />
        {stale && (
          <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 align-middle text-xs leading-none font-medium whitespace-nowrap text-accent-ink">
            adiada {entry.migrationCount}×
          </span>
        )}
        {movedTo && (entry.status === 'migrated' || entry.status === 'scheduled') && (
          <span className="ml-2 align-middle text-xs whitespace-nowrap text-muted">{entry.status === 'scheduled' ? '<' : '>'} {movedTo}</span>
        )}
        {(entry.repeat || entry.seriesId) && (
          <Repeat size={13} aria-label="Repete" className="ml-1.5 inline align-[-1px] text-muted" />
        )}
      </button>
      {/* What is attached, right after the words (a bullet with no words is only its attachments). */}
      {entry.attach && entry.attach.length > 0 && (
        <AttachmentChips attach={entry.attach} className={cx('min-h-(--g) min-w-0', entry.text && 'ml-1')} />
      )}
      </span>
      {/* A bullet with bullets under it folds them away; folded, it shows how many. */}
      {inside !== undefined && (
        <button
          type="button"
          aria-label={entry.collapsed ? `Abrir ${inside} dentro de ${entry.text}` : `Recolher o que está dentro de ${entry.text}`}
          aria-expanded={!entry.collapsed}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            feedback('type')
            onFold()
          }}
          className={cx(
            'flex h-(--g) shrink-0 items-center gap-0.5 rounded-md px-1 text-xs tabular-nums hover:bg-surface-2',
            entry.collapsed ? 'text-ink-2' : 'text-muted/50',
          )}
        >
          <ChevronRight
            size={14}
            aria-hidden
            className={cx('transition-transform duration-200 ease-out', !entry.collapsed && 'rotate-90')}
          />
          {entry.collapsed && <span className="animate-fade">{inside}</span>}
        </button>
      )}
    </li>
  )
}

/** Where a bullet went, in a few words: a day (18/12), a month (janeiro de 2027) or a collection's name. */
export function placeLabel(place: Place, titles?: Map<string, string>): string {
  if (place.log === 'daily' && place.date) return formatDay(place.date, 'dd/MM')
  if (place.log === 'collection') return titles?.get(place.collection ?? '') ?? 'coleção'
  return place.month ? monthLabel(place.month) : ''
}

/**
 * What a line says: its time and its text. A dropped bullet is struck through by one even line, the
 * same on every line it takes, carried on from its sign (the sign draws the start of it). `found` and
 * `timeFound`: what the search found in it, to be tinted.
 */
export function LineText({
  entry,
  struck,
  found,
  timeFound,
}: {
  entry: Pick<Entry, 'time' | 'text' | 'type'>
  struck?: boolean
  found?: readonly Range[]
  timeFound?: boolean
}) {
  return (
    <span className={cx(struck && 'strike')}>
      {entry.time && (
        <span className="mr-1.5 font-display text-sm leading-none tabular-nums text-ink-2">
          <Tinted text={entry.time} found={timeFound ? [{ from: 0, to: entry.time.length }] : undefined} />
        </span>
      )}
      <span className={cx(entry.type === 'note' && !struck && 'text-ink-2')}>
        <Formatted text={entry.text} found={found} />
      </span>
    </span>
  )
}
