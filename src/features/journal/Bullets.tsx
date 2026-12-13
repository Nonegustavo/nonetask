import { useState } from 'react'
import { SkeletonLines, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { Entry } from '../../db/types'
import { tapFeedback } from '../../lib/haptics'
import { EntrySheet } from './EntrySheet'
import { isStale, pageLines, type JournalPage } from './logic'
import { Sign, signShape } from './Sign'
import { toggleDone } from './store'

/**
 * A page's bullets, each under its parent, one row of the grid per line: the sign fills a square, each
 * level of indent is a square more, and the text starts on the next dot. Tapping the sign of a task
 * checks it off; the text opens it.
 */
export function Bullets({ page, entries, empty }: { page: JournalPage; entries: Entry[] | undefined; empty?: string }) {
  const [open, setOpen] = useState<string>()
  const { staleAfter } = useSettings()
  if (!entries) return <SkeletonLines lines={3} />
  const lines = pageLines(entries)
  const selected = entries.find((e) => e.id === open)
  return (
    <>
      {lines.length === 0 ? (
        empty !== '' && <p className="g-line pl-(--g) text-muted">{empty ?? 'Nada anotado ainda.'}</p>
      ) : (
        <ul>
          {lines.map(({ entry, depth }) => (
            <BulletRow
              key={entry.id}
              entry={entry}
              depth={depth}
              stale={isStale(entry, staleAfter)}
              onOpen={() => setOpen(entry.id)}
            />
          ))}
        </ul>
      )}
      {selected && <EntrySheet page={page} entry={selected} onClose={() => setOpen(undefined)} />}
    </>
  )
}

/** The left of a line: as many squares as it hangs deep. */
export const indentStyle = (depth: number) => ({ paddingLeft: `calc(var(--g) * ${depth})` })

function BulletRow({ entry, depth, stale, onOpen }: { entry: Entry; depth: number; stale: boolean; onOpen: () => void }) {
  const closed = entry.status !== 'open'
  const checkable = entry.type === 'task' && (entry.status === 'open' || entry.status === 'done')
  const sign = <Sign shape={signShape(entry.type, entry.status)} />
  return (
    <li className="g-line flex items-start" style={indentStyle(depth)}>
      {checkable ? (
        <button
          type="button"
          aria-label={entry.status === 'done' ? `Reabrir: ${entry.text}` : `Concluir: ${entry.text}`}
          onClick={() => {
            tapFeedback()
            void toggleDone(entry.id)
          }}
          className="g-cell rounded-md text-accent-ink hover:bg-surface-2"
        >
          {sign}
        </button>
      ) : (
        <span className={cx('g-cell', closed ? 'text-muted' : 'text-ink-2')}>{sign}</span>
      )}
      <button
        type="button"
        onClick={onOpen}
        className={cx(
          'g-line min-w-0 flex-1 rounded-md text-left hover:bg-surface-2',
          closed && 'text-muted',
          entry.status === 'cancelled' && 'line-through',
        )}
      >
        <LineText entry={entry} />
        {stale && (
          <span className="ml-2 rounded-full bg-[var(--tone-review)]/15 px-2 py-0.5 align-middle text-xs leading-none font-medium whitespace-nowrap text-[var(--tone-review)]">
            adiada {entry.migrationCount}×
          </span>
        )}
      </button>
    </li>
  )
}

/** What a line says: its signifiers (* !), its time and its text. */
export function LineText({ entry }: { entry: Pick<Entry, 'priority' | 'inspiration' | 'time' | 'text' | 'type'> }) {
  return (
    <>
      {entry.priority && <span className="mr-1 font-semibold text-accent-ink">*</span>}
      {entry.inspiration && <span className="mr-1 font-semibold text-accent-ink">!</span>}
      {entry.time && <span className="mr-1.5 text-sm tabular-nums text-ink-2">{entry.time}</span>}
      <span className={cx(entry.type === 'note' && 'text-ink-2')}>{entry.text}</span>
    </>
  )
}
