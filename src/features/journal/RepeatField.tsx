import { useLiveQuery } from 'dexie-react-hooks'
import { Field, Select, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Entry, Repeat } from '../../db/types'
import { useToday } from '../../lib/useToday'
import { WEEKDAY_SHORT, weekdayOf } from './repeat'
import { setRepeat } from './store'

type Choice = '' | Repeat['every']

/**
 * How a day's bullet repeats: not at all, every day, on business days, on some weekdays or every month.
 * On a copy it is the series that changes. A change takes effect at once (no Salvar), like a signifier.
 */
export function RepeatField({ entry }: { entry: Entry }) {
  const today = useToday()
  const found = useLiveQuery(async () => ({ source: entry.seriesId ? await db.entries.get(entry.seriesId) : entry }), [entry])
  if (!found) return null
  // The series' first bullet was deleted: its copies don't repeat any more.
  if (!found.source || found.source.deleted) return null
  const series = found.source
  const repeat = series.repeat
  const day = series.date ?? entry.date ?? today
  const own = weekdayOf(day)
  const days = repeat?.every === 'week' ? (repeat.days?.length ? repeat.days : [own]) : [own]

  const choose = (every: Choice) =>
    void setRepeat(entry.id, every === '' ? undefined : every === 'week' ? { every, days } : { every }, today)

  return (
    <div>
      <Field label="Repetir">
        <Select value={repeat?.every ?? ''} onChange={(event) => choose(event.target.value as Choice)}>
          <option value="">Não repete</option>
          <option value="day">Todo dia</option>
          <option value="weekdays">Dias úteis (sem feriados nacionais)</option>
          <option value="week">Toda semana…</option>
          <option value="month">Todo mês, no dia {Number(day.slice(8, 10))}</option>
        </Select>
      </Field>
      {repeat?.every === 'week' && (
        <div role="group" aria-label="Dias da semana" className="mt-2 flex flex-wrap gap-1.5">
          {WEEKDAY_SHORT.map((label, weekday) => {
            const on = days.includes(weekday)
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = on ? days.filter((d) => d !== weekday) : [...days, weekday].sort()
                  if (next.length > 0) void setRepeat(entry.id, { every: 'week', days: next }, today)
                }}
                className={cx(
                  'h-9 min-w-11 rounded-full border px-2 text-sm transition',
                  on ? 'border-accent-ink bg-surface-2 font-medium text-ink' : 'border-line text-ink-2 hover:bg-surface-2',
                )}
              >
                {label}
              </button>
            )
          })}
        </div>
      )}
      {repeat && (
        <p className="mt-1 text-xs text-muted">
          Uma cópia nova aparece em cada dia. A que ficar aberta não vai para a Revisão.
        </p>
      )}
    </div>
  )
}
