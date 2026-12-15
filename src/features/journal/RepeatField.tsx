import { useLiveQuery } from 'dexie-react-hooks'
import { Field, Select, cx } from '../../components/ui'
import { db } from '../../db/schema'
import type { Entry, Repeat } from '../../db/types'
import { useToday } from '../../lib/useToday'
import { WEEKDAY_SHORT, repeatLabel, weekdayOf, yearDayLabel } from './repeat'
import { setRepeat } from './store'

type Choice = '' | Repeat['every']

/**
 * How a day's bullet repeats: not at all, every day, on workdays, on some weekdays, every month or every
 * year; and, for the last three, what happens when the day is a weekend or a holiday.
 * On a copy it is the series that changes. A change takes effect at once (no Salvar), like a signifier.
 */
export function RepeatField({ entry }: { entry: Entry }) {
  const today = useToday()
  const found = useLiveQuery(async () => ({ source: entry.seriesId ? await db.entries.get(entry.seriesId) : entry }), [entry])
  if (!found) return null
  // The series' first bullet was deleted: its copies don't repeat any more.
  if (!found.source || (found.source.deleted && !found.source.repeat?.keepsGoing)) return null
  const series = found.source
  const repeat = series.repeat
  const day = series.date ?? entry.date ?? today
  const own = weekdayOf(day)
  const days = repeat?.every === 'week' ? (repeat.days?.length ? repeat.days : [own]) : [own]

  const shift = repeat?.shift
  const choose = (every: Choice) =>
    void setRepeat(
      entry.id,
      every === '' ? undefined : { every, ...(every === 'week' && { days }), ...(shift && every !== 'day' && every !== 'weekdays' && { shift }) },
      today,
    )
  const setShift = (value: '' | 'next' | 'previous') =>
    repeat && void setRepeat(entry.id, { every: repeat.every, ...(repeat.days && { days: repeat.days }), ...(value && { shift: value }) }, today)
  const shiftable = repeat && repeat.every !== 'day' && repeat.every !== 'weekdays'

  return (
    <div>
      <Field label="Repetir">
        <Select value={repeat?.every ?? ''} onChange={(event) => choose(event.target.value as Choice)}>
          <option value="">Não repete</option>
          <option value="day">Todo dia</option>
          <option value="weekdays">Dias úteis (sem fins de semana e feriados)</option>
          <option value="week">Toda semana…</option>
          <option value="month">Todo mês, no dia {Number(day.slice(8, 10))}</option>
          <option value="year">Todo ano, em {yearDayLabel(day)}</option>
        </Select>
      </Field>
      {shiftable && (
        <div className="mt-2">
          <Field label="Se cair em fim de semana ou feriado">
            <Select value={shift ?? ''} onChange={(event) => setShift(event.target.value as '' | 'next' | 'previous')}>
              <option value="">Fica no mesmo dia</option>
              <option value="next">Vai para o próximo dia útil</option>
              <option value="previous">Vem para o dia útil antes</option>
            </Select>
          </Field>
        </div>
      )}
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
                  if (next.length > 0) void setRepeat(entry.id, { every: 'week', days: next, ...(shift && { shift }) }, today)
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
          {repeatLabel(repeat, day)}. Uma cópia nova aparece em cada dia; a que ficar aberta não vai para a Revisão. Os feriados
          ficam em Ajustes.
        </p>
      )}
    </div>
  )
}
