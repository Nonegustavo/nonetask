import { Check } from 'lucide-react'
import { Link } from 'react-router'
import { Modal } from '../../components/Modal'
import { cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { Entry } from '../../db/types'
import { feedback } from '../../lib/haptics'
import { entryMarks, signifiersOf } from './marks'
import { setMark } from './store'

/**
 * The square before a bullet's sign, where its signifiers go (* !): in the margin for a bullet at the
 * top, in the indent for one hanging under another. Empty, it's still there to be tapped.
 */
export function MarkCell({ entry, depth, onClick }: { entry: Pick<Entry, 'priority' | 'inspiration' | 'marks' | 'text'>; depth: number; onClick: () => void }) {
  return <MarkSlot marks={entryMarks(entry)} depth={depth} label={entry.text} onClick={onClick} />
}

/** The square itself, for a bullet or for the line being written. */
export function MarkSlot({ marks, depth, label, onClick }: { marks: string[]; depth: number; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={marks.length ? `Sinais: ${marks.join(' ')}. Tocar para mudar.` : `Pôr um sinal em: ${label}`}
      className="absolute top-0 flex h-(--g) w-(--g) items-center justify-center rounded-md font-semibold text-accent-ink hover:bg-surface-2"
      style={{ left: `calc(var(--g) * ${depth - 1})` }}
    >
      <MarkText marks={marks} />
    </button>
  )
}

/** One symbol at full size; two or more squeezed into the square. */
export function MarkText({ marks }: { marks: string[] }) {
  if (marks.length === 0) return null
  return (
    <span className={cx('leading-none whitespace-nowrap', marks.length === 1 ? 'text-base' : marks.length === 2 ? 'text-xs tracking-tighter' : 'text-[10px] tracking-tighter')}>
      {marks.length > 3 ? `${marks.slice(0, 2).join('')}…` : marks.join('')}
    </span>
  )
}

/** The signifiers to put on a bullet or take off it, each with what it means. */
export function MarkPicker({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  return (
    <SignifierPicker
      label={entry.text}
      selected={entryMarks(entry)}
      onToggle={(symbol, on) => void setMark(entry.id, symbol, on)}
      onClose={onClose}
    />
  )
}

/** The journal's signifiers, to tick on or off: for a bullet, or for the line being written. */
export function SignifierPicker({
  label,
  selected,
  onToggle,
  onClose,
}: {
  label?: string
  selected: string[]
  onToggle: (symbol: string, on: boolean) => void
  onClose: () => void
}) {
  const settings = useSettings()
  const signifiers = signifiersOf(settings)
  const on = new Set(selected)
  return (
    <Modal open title="Sinais" onClose={onClose}>
      {label && <p className="mb-3 truncate text-sm text-ink-2">{label}</p>}
      <ul className="space-y-1.5">
        {signifiers.map(({ symbol, meaning }) => {
          const active = on.has(symbol)
          return (
            <li key={symbol}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => {
                  feedback('marks')
                  onToggle(symbol, !active)
                }}
                className={cx(
                  'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition',
                  active ? 'border-accent-ink bg-surface-2' : 'border-line hover:bg-surface-2',
                )}
              >
                <span className="w-6 text-center text-lg font-semibold text-accent-ink">{symbol}</span>
                <span className="flex-1">{meaning}</span>
                {active && <Check size={18} className="text-accent-ink" />}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-muted">
        Os sinais e o que cada um quer dizer ficam em{' '}
        <Link to="/ajustes" onClick={onClose} className="underline">
          Ajustes
        </Link>
        .
      </p>
    </Modal>
  )
}
