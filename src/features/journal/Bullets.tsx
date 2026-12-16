import { Repeat } from 'lucide-react'
import { useState, type PointerEvent } from 'react'
import { useGridSnap } from '../../components/gridSnap'
import { SkeletonLines, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { Entry } from '../../db/types'
import { feedback } from '../../lib/haptics'
import { EntrySheet } from './EntrySheet'
import { hideDoneLines, isStale, pageLines, type JournalPage } from './logic'
import { MarkCell, MarkPicker } from './MarkControls'
import { NoteLink } from './NoteLink'
import { Sign, signShape } from './Sign'
import { fullIndex, useReorder, type Dragging } from './reorder'
import { reorderEntry, toggleDone } from './store'

/**
 * A page's bullets, each under its parent, one row of the grid per line: the signifiers (* !) sit in
 * the square before the bullet's sign, the sign fills a square, each level of indent is a square more,
 * and the text starts on the next dot. Tapping the sign of a task or an event checks it off; the text opens it; the
 * square before the sign puts a signifier on it.
 */
export function Bullets({ page, entries, empty }: { page: JournalPage; entries: Entry[] | undefined; empty?: string }) {
  const [open, setOpen] = useState<string>()
  const [marking, setMarking] = useState<string>()
  const { staleAfter, hideDone } = useSettings()
  const all = entries ? pageLines(entries) : []
  const lines = hideDone ? hideDoneLines(all) : all
  const { list, dragging, start } = useReorder(lines, (id, index) => void reorderEntry(page, id, fullIndex(all, lines, id, index)))
  if (!entries) return <SkeletonLines lines={3} />
  const selected = entries.find((e) => e.id === open)
  const toMark = entries.find((e) => e.id === marking)
  return (
    <>
      {lines.length === 0 ? (
        empty !== '' && <p className="g-line pl-(--g) text-muted">{empty ?? 'Nada anotado ainda.'}</p>
      ) : (
        // Hold a line to lift it, then drag it up or down among the lines under the same parent.
        <ul ref={list} className="relative">
          {lines.map(({ entry, depth }) => (
            <BulletRow
              key={entry.id}
              entry={entry}
              depth={depth}
              stale={isStale(entry, staleAfter)}
              onOpen={() => setOpen(entry.id)}
              onMark={() => setMarking(entry.id)}
              onHold={(event) => start(event, entry, depth)}
              lifted={dragging?.id === entry.id ? dragging : undefined}
            />
          ))}
          {dragging && (
            <li
              aria-hidden
              className="pointer-events-none absolute right-0 h-0.5 -translate-y-1/2 rounded-full bg-accent-ink"
              style={{ top: dragging.markY, left: `calc(var(--g) * ${dragging.depth})` }}
            />
          )}
        </ul>
      )}
      {selected && <EntrySheet page={page} entry={selected} onClose={() => setOpen(undefined)} />}
      {toMark && <MarkPicker entry={toMark} onClose={() => setMarking(undefined)} />}
    </>
  )
}

/** The left of a line: as many squares as it hangs deep. */
export const indentStyle = (depth: number) => ({ paddingLeft: `calc(var(--g) * ${depth})` })

function BulletRow({
  entry,
  depth,
  stale,
  onOpen,
  onMark,
  onHold,
  lifted,
}: {
  entry: Entry
  depth: number
  stale: boolean
  onOpen: () => void
  onMark: () => void
  onHold: (event: PointerEvent<HTMLLIElement>) => void
  lifted?: Dragging
}) {
  const closed = entry.status !== 'open'
  const cancelled = entry.status === 'cancelled'
  // A task or an event checks off by its sign; a note doesn't.
  const checkable = entry.type !== 'note' && (entry.status === 'open' || entry.status === 'done')
  const sign = <Sign shape={signShape(entry.type, entry.status)} />
  const { row, content } = useGridSnap<HTMLLIElement, HTMLButtonElement>()
  return (
    <li
      ref={row}
      data-entry-id={entry.id}
      onPointerDown={onHold}
      className={cx(
        'g-line relative flex items-start select-none [-webkit-touch-callout:none]',
        lifted && 'z-10 rounded-md bg-surface-2 shadow-lg shadow-black/40 ring-1 light:shadow-black/10 ring-line',
      )}
      style={{ ...indentStyle(depth), ...(lifted && { transform: `translateY(${lifted.dy}px)` }) }}
    >
      <MarkCell entry={entry} depth={depth} onClick={onMark} />
      {checkable ? (
        <button
          type="button"
          aria-label={entry.status === 'done' ? `Reabrir: ${entry.text}` : `Concluir: ${entry.text}`}
          onClick={() => {
            feedback('done')
            void toggleDone(entry.id)
          }}
          className={cx('g-cell rounded-md hover:bg-surface-2', entry.status === 'done' ? 'text-muted' : 'text-accent-ink')}
        >
          {sign}
        </button>
      ) : (
        <span className={cx('g-cell', closed ? 'text-muted' : 'text-ink-2')}>{sign}</span>
      )}
      <button
        ref={content}
        type="button"
        onClick={onOpen}
        className={cx('g-line min-w-0 flex-1 rounded-md text-left hover:bg-surface-2', closed && 'text-muted')}
      >
        <LineText entry={entry} struck={cancelled} />
        {stale && (
          <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 align-middle text-xs leading-none font-medium whitespace-nowrap text-accent-ink">
            adiada {entry.migrationCount}×
          </span>
        )}
        {(entry.repeat || entry.seriesId) && (
          <Repeat size={13} aria-label="Repete" className="ml-1.5 inline align-[-1px] text-muted" />
        )}
      </button>
      {entry.note && <NoteLink note={entry.note} />}
    </li>
  )
}

/**
 * What a line says: its time and its text. A dropped bullet is struck through by one even line, the
 * same on every line it takes, carried on from its sign (the sign draws the start of it).
 */
export function LineText({ entry, struck }: { entry: Pick<Entry, 'time' | 'text' | 'type'>; struck?: boolean }) {
  return (
    <span className={cx(struck && 'strike')}>
      {entry.time && <span className="mr-1.5 font-display text-sm leading-none tabular-nums text-ink-2">{entry.time}</span>}
      <span className={cx(entry.type === 'note' && !struck && 'text-ink-2')}>{entry.text}</span>
    </span>
  )
}
