import { cx } from '../../components/ui'
import type { Entry } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { monthLabel } from '../../lib/months'
import { LineText } from '../journal/Bullets'
import { MarkText } from '../journal/MarkControls'
import { entryMarks } from '../journal/marks'
import { Sign, signShape } from '../journal/Sign'
import type { SearchHit } from './search'

/** A bullet found, as its page draws it: its signifiers, its sign (the same drawing) and its text. */
export function EntryHit({ entry }: { entry: Entry }) {
  const closed = entry.status !== 'open'
  const marks = entryMarks(entry)
  return (
    <span className="flex items-start">
      <span className="flex h-(--g) w-(--g) shrink-0 items-center justify-center font-semibold text-accent-ink">
        <MarkText marks={marks} />
      </span>
      <span className={cx('shrink-0', closed ? 'text-muted' : entry.type === 'note' ? 'text-ink-2' : 'text-accent-ink')}>
        <Sign shape={signShape(entry.type, entry.status)} />
      </span>
      <span className={cx('g-line line-clamp-2 min-w-0 flex-1', closed && 'text-muted')}>
        <LineText entry={entry} struck={entry.status === 'cancelled'} />
      </span>
    </span>
  )
}

/** The page a hit is on, in words. */
export function hitPlace(hit: SearchHit, today: string, titles?: Map<string, string>): string {
  if (hit.kind === 'reflection') {
    const { date, month } = hit.reflection
    return date ? `Reflexão · ${date === today ? 'hoje' : formatDay(date, "d 'de' MMMM 'de' yyyy")}` : `Reflexão · ${monthLabel(month ?? '')}`
  }
  const { log, date, month, collection } = hit.entry
  if (log === 'future') return `Registro futuro · ${monthLabel(month ?? '')}`
  if (log === 'monthly') return `Mês · ${monthLabel(month ?? '')}`
  if (log === 'collection') return titles?.get(collection ?? '') ? `Coleção · ${titles.get(collection ?? '')}` : 'Coleção'
  return date === today ? 'Hoje' : formatDay(date ?? today, "EEE, d 'de' MMMM 'de' yyyy")
}
