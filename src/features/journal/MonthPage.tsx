import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { SwipePager } from '../../components/SwipePager'
import { Button, IconButton, Page, Segmented, SkeletonLines, cx } from '../../components/ui'
import { useMonths, usePage, useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { CalendarView, DayKey, Entry, MonthKey } from '../../db/types'
import { formatDay, shiftDay, weekStart } from '../../lib/dates'
import { dayOfMonth, daysInMonth, monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { Bullets } from './Bullets'
import { CopyPageButton } from './CopyPageButton'
import { FitRow, SummaryItem, summaryLines } from './DaySummary'
import type { JournalPage } from './logic'
import { ReflectionCard } from './Reflection'

const isMonth = (value: string | null): value is MonthKey => !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

/**
 * The month's page, as a sheet of the notebook: its calendar (a line a day, or the weeks), the month's
 * own task list and its reflection. Swiping sideways turns to the month before or after; a day of the
 * calendar opens that day's page.
 */
export default function MonthPage() {
  const today = useToday()
  const [params, setParams] = useSearchParams()
  // Another screen (a month of the future log) opens a month as ?mes=AAAA-MM.
  const asked = params.get('mes')
  const current = monthOf(today)
  const month = isMonth(asked) ? asked : current
  const turn = useCallback(
    (next: MonthKey) =>
      setParams(
        (now) => {
          const params = new URLSearchParams(now)
          if (next === current) params.delete('mes')
          else params.set('mes', next)
          return params
        },
        { replace: true },
      ),
    [current, setParams],
  )
  const drawMonth = useCallback((key: MonthKey) => <MonthPaper month={key} today={today} />, [today])

  return (
    <Page
      title="Mês"
      tone="month"
      actions={
        <>
          <CopyPageButton page={{ log: 'monthly', month }} title={monthLabel(month)} reflectionId={`month:${month}`} />
          <IconButton label="Mês anterior" onClick={() => turn(shiftMonth(month, -1))}>
            <ChevronLeft size={20} />
          </IconButton>
          {month !== current && (
            <Button size="sm" onClick={() => turn(current)}>
              Este mês
            </Button>
          )}
          <IconButton label="Próximo mês" onClick={() => turn(shiftMonth(month, 1))}>
            <ChevronRight size={20} />
          </IconButton>
        </>
      }
    >
      <SwipePager
        value={month}
        neighbor={(key, side) => shiftMonth(key, side)}
        // Month keys (yyyy-MM) sort as text.
        compare={(a, b) => a.localeCompare(b)}
        onChange={turn}
        ahead
      >
        {drawMonth}
      </SwipePager>
    </Page>
  )
}

function MonthPaper({ month, today }: { month: MonthKey; today: DayKey }) {
  const page: JournalPage = { log: 'monthly', month }
  const tasks = usePage(page)
  const days = useMonths('daily', month, month)
  const { calendarView = 'list' } = useSettings()
  const [y, m] = month.split('-')

  return (
    <article className="paper flex-1" aria-label={monthLabel(month)}>
      <header className="mb-(--g)">
        <p className="g-line font-display text-sm font-medium text-ink-2 tabular-nums">
          {m}/{y}
        </p>
        <h2 className="g-line font-display text-xl font-semibold first-letter:uppercase">
          {monthLabel(month)}
          {month === monthOf(today) && <span className="ml-2 font-sans text-xs font-semibold tracking-[0.06em] text-accent-ink uppercase">este mês</span>}
        </h2>
      </header>

      <section aria-label="Calendário" className="mb-(--g)">
        <div className="flex h-[calc(var(--g)*2)] items-center justify-between">
          <h3 className="font-display font-semibold">Calendário</h3>
          <Segmented<CalendarView>
            label="Ver o calendário"
            value={calendarView}
            onChange={(view) => void updateSettings(() => ({ calendarView: view }))}
            options={[
              { value: 'list', label: 'Lista' },
              { value: 'weeks', label: 'Semanas' },
            ]}
          />
        </div>
        {!days ? (
          <SkeletonLines lines={6} />
        ) : calendarView === 'weeks' ? (
          <WeeksCalendar month={month} today={today} entries={days} />
        ) : (
          <ListCalendar month={month} today={today} entries={days} />
        )}
      </section>

      <section aria-label="Tarefas do mês">
        <h3 className="g-line font-display font-semibold">Tarefas do mês</h3>
        <Bullets page={page} entries={tasks} empty="" adder={{ placeholder: 'Tarefa do mês…' }} />
      </section>

      <div className="mt-(--g)">
        <ReflectionCard page={{ month }} title="Reflexão do mês" onPaper />
      </div>
    </article>
  )
}

/** The days' bullets, by day, in their page's order. */
function byDay(entries: Entry[]): Map<DayKey, Entry[]> {
  const days = new Map<DayKey, Entry[]>()
  for (const entry of entries) if (entry.date) days.set(entry.date, [...(days.get(entry.date) ?? []), entry])
  for (const [day, rows] of days) days.set(day, summaryLines(rows))
  return days
}

const isWeekend = (day: DayKey) => [0, 6].includes(new Date(`${day}T12:00:00`).getDay())
const dayLabel = (day: DayKey, count: number) =>
  `Abrir ${formatDay(day, "EEEE, d 'de' MMMM")}${count ? `, ${count} ${count === 1 ? 'anotação' : 'anotações'}` : ''}`

/** A line a day: the day, then what its page has, as much as fits and "+N" for the rest. */
function ListCalendar({ month, today, entries }: { month: MonthKey; today: DayKey; entries: Entry[] }) {
  const navigate = useNavigate()
  const days = byDay(entries)
  return (
    <ol>
      {Array.from({ length: daysInMonth(month) }, (_, i) => {
        const day = dayOfMonth(month, i + 1)
        const rows = days.get(day) ?? []
        return (
          <li key={day}>
            <button
              type="button"
              onClick={() => navigate(`/?dia=${day}`)}
              aria-label={dayLabel(day, rows.length)}
              className="g-line flex w-full items-center gap-2 rounded-md text-left text-sm hover:bg-surface-2"
            >
              <span
                className={cx(
                  'w-[calc(var(--g)*2)] shrink-0 font-display tabular-nums',
                  day === today ? 'font-semibold text-accent-ink' : isWeekend(day) ? 'text-muted' : 'text-ink-2',
                )}
              >
                {formatDay(day, 'dd EEEEEE')}
              </span>
              <FitRow entries={rows} />
            </button>
          </li>
        )
      })}
    </ol>
  )
}

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const SHOWN_IN_CELL = 2

/** The month in weeks, Sunday first, like a wall calendar: each day with its first bullets and "+N". */
function WeeksCalendar({ month, today, entries }: { month: MonthKey; today: DayKey; entries: Entry[] }) {
  const navigate = useNavigate()
  const days = byDay(entries)
  const last = dayOfMonth(month, 31)
  const cells: DayKey[] = []
  for (let day = weekStart(dayOfMonth(month, 1)); day <= last || cells.length % 7 !== 0; day = shiftDay(day, 1)) cells.push(day)

  return (
    <div className="text-xs">
      <div className="grid grid-cols-7" aria-hidden>
        {WEEKDAYS.map((label, i) => (
          <span key={i} className="g-line text-center font-medium text-muted">
            {label}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7">
        {cells.map((day) => {
          const inMonth = monthOf(day) === month
          const rows = inMonth ? (days.get(day) ?? []) : []
          const hidden = rows.length - SHOWN_IN_CELL
          return (
            <li key={day} className="min-w-0 [&:not(:nth-child(7n+1))>button]:border-l">
              <button
                type="button"
                onClick={() => navigate(`/?dia=${day}`)}
                aria-label={dayLabel(day, rows.length)}
                className={cx(
                  // The borders sit inside the cell's three squares, so the weeks stay on the dots.
                  'flex h-[calc(var(--g)*3)] w-full min-w-0 flex-col items-stretch overflow-hidden border-t border-line px-0.5 text-left hover:bg-surface-2',
                  !inMonth && 'opacity-40',
                )}
              >
                <span
                  className={cx(
                    'mt-0.5 self-start rounded-full px-1 font-display leading-5 tabular-nums',
                    day === today ? 'bg-accent font-bold text-on-accent' : 'font-medium text-ink-2',
                  )}
                >
                  {Number(day.slice(8))}
                </span>
                {rows.slice(0, SHOWN_IN_CELL).map((entry) => (
                  <SummaryItem key={entry.id} entry={entry} hideTime className="text-[11px] leading-4" />
                ))}
                {hidden > 0 && <span className="text-[11px] leading-4 font-medium text-muted">+{hidden}</span>}
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
