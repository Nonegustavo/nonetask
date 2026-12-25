import type { EntryStatus, EntryType } from '../../db/types'
import { cx } from '../../components/ui'

/**
 * How a bullet's sign looks: the kind and what became of it. `done-event` is an event that happened
 * (a workout done, say): the circle with a cross; `cancelled-event`, one that was called off: the circle
 * with the line through its text starting at it; `skipped`, a task set aside for the day.
 */
export type SignShape = 'task' | 'done' | 'migrated' | 'scheduled' | 'cancelled' | 'skipped' | 'event' | 'done-event' | 'cancelled-event' | 'note'

/** Whether the sign is of a dropped bullet: the line through its text starts at it. */
export const isStruck = (shape: SignShape): boolean => shape === 'cancelled' || shape === 'cancelled-event' || shape === 'skipped'

export function signShape(type: EntryType, status: EntryStatus | 'skipped'): SignShape {
  if (type === 'note') return 'note'
  if (type === 'event') return status === 'done' ? 'done-event' : status === 'cancelled' ? 'cancelled-event' : 'event'
  switch (status) {
    case 'done':
      return 'done'
    case 'migrated':
      return 'migrated'
    case 'scheduled':
      return 'scheduled'
    case 'cancelled':
      return 'cancelled'
    case 'skipped':
      return 'skipped'
    default:
      return 'task'
  }
}

/**
 * A bullet's sign, drawn to fill one square of the page's grid, so it sits in the square like a pen
 * mark and never shifts with the font: • tarefa, × feita, > migrada, < agendada, ◦ evento (vazado, do
 * tamanho do ponto da tarefa), – nota.
 */
export function Sign({ shape, className }: { shape: SignShape; className?: string }) {
  const line = { stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, fill: 'none' }
  return (
    <svg viewBox="0 0 28 28" aria-hidden className={cx('g-cell block', className)}>
      {(shape === 'task' || shape === 'cancelled' || shape === 'skipped') && <circle cx={14} cy={14} r={3.2} fill="currentColor" />}
      {shape === 'done' && (
        <>
          <path d="M9.5 9.5 18.5 18.5" {...line} />
          <path d="M18.5 9.5 9.5 18.5" {...line} />
        </>
      )}
      {shape === 'migrated' && <path d="M11 8.5 17 14l-6 5.5" {...line} strokeLinejoin="round" />}
      {shape === 'scheduled' && <path d="M17 8.5 11 14l6 5.5" {...line} strokeLinejoin="round" />}
      {/* An event: the task's dot, the same size, drawn hollow. */}
      {(shape === 'event' || shape === 'done-event' || shape === 'cancelled-event') && <circle cx={14} cy={14} r={2.75} {...line} strokeWidth={1.4} />}
      {/* A done event: the done task's ×, drawn over the hollow dot. */}
      {shape === 'done-event' && <path d="M9.5 9.5 18.5 18.5M18.5 9.5 9.5 18.5" {...line} />}
      {shape === 'note' && <path d="M9 14h10" {...line} />}
      {/* A dropped bullet: the line through its text starts here, at the dot (at the rim of an event's hollow one). */}
      {(shape === 'cancelled' || shape === 'skipped') && <path d="M14 14H28" stroke="currentColor" strokeWidth={1.5} />}
      {shape === 'cancelled-event' && <path d="M17.4 14H28" stroke="currentColor" strokeWidth={1.5} />}
    </svg>
  )
}
