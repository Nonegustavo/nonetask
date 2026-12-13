import { useState } from 'react'
import { Empty, SkeletonLines, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { Entry } from '../../db/types'
import { tapFeedback } from '../../lib/haptics'
import { EntrySheet } from './EntrySheet'
import { bulletSign, isStale, pageLines, type JournalPage } from './logic'
import { toggleDone } from './store'

/** A page's bullets, each under its parent. Tapping the sign of a task checks it off; the text opens it. */
export function Bullets({ page, entries, empty }: { page: JournalPage; entries: Entry[] | undefined; empty?: string }) {
  const [open, setOpen] = useState<string>()
  const { staleAfter } = useSettings()
  if (!entries) return <SkeletonLines lines={3} />
  const lines = pageLines(entries)
  const selected = entries.find((e) => e.id === open)
  return (
    <>
      {lines.length === 0 ? (
        <Empty>{empty ?? 'Nada anotado ainda.'}</Empty>
      ) : (
        <ul className="-mx-1">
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

function BulletRow({ entry, depth, stale, onOpen }: { entry: Entry; depth: number; stale: boolean; onOpen: () => void }) {
  const closed = entry.status !== 'open'
  const checkable = entry.type === 'task' && (entry.status === 'open' || entry.status === 'done')
  const sign = bulletSign(entry)
  return (
    <li className="flex items-start gap-1" style={{ paddingLeft: `${depth * 1.25}rem` }}>
      {checkable ? (
        <button
          type="button"
          aria-label={entry.status === 'done' ? `Reabrir: ${entry.text}` : `Concluir: ${entry.text}`}
          onClick={() => {
            tapFeedback()
            void toggleDone(entry.id)
          }}
          className="flex size-9 shrink-0 items-center justify-center rounded-lg font-mono text-lg text-accent-ink hover:bg-surface-2"
        >
          {sign}
        </button>
      ) : (
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center font-mono text-lg text-ink-2">
          {sign}
        </span>
      )}
      <button
        type="button"
        onClick={onOpen}
        className={cx(
          'min-h-9 min-w-0 flex-1 rounded-lg px-1 py-1.5 text-left hover:bg-surface-2',
          closed && 'text-muted',
          entry.status === 'cancelled' && 'line-through',
        )}
      >
        {entry.priority && <span className="mr-1 font-semibold text-accent-ink">*</span>}
        {entry.inspiration && <span className="mr-1 font-semibold text-accent-ink">!</span>}
        {entry.time && <span className="mr-1.5 text-sm tabular-nums text-ink-2">{entry.time}</span>}
        <span className={cx(entry.type === 'note' && 'text-ink-2')}>{entry.text}</span>
        {stale && (
          <span className="ml-2 rounded-full bg-[var(--tone-review)]/15 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-[var(--tone-review)]">
            adiada {entry.migrationCount}×
          </span>
        )}
      </button>
    </li>
  )
}
