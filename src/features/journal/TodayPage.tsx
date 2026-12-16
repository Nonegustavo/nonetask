import { getWeek } from 'date-fns'
import { Eye, EyeOff, Search } from 'lucide-react'
import { useCallback, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { DayPager } from '../../components/DayPager'
import { Button, IconButton, Page } from '../../components/ui'
import { usePage, useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { holidayOn, holidaySettings } from '../../lib/holidays'
import { formatDay, parseDay, relativeDay, WEEK_STARTS_ON, type DayKey } from '../../lib/dates'
import { useToday } from '../../lib/useToday'
import { LinkedLines } from '../linked/LinkedLines'
import { Bullets } from './Bullets'
import { MonthBlock, OthersBlock } from './DayAside'
import { DailyNoteButton, openDailyNote } from './NoteLink'
import type { JournalPage } from './logic'
import { QuickAdd } from './QuickAdd'
import { ReflectionCard } from './Reflection'
import { ensureRepeats } from './store'
import { WeekStrip } from './WeekStrip'

/** The writing line of a day's page, for "Novo registro" to bring the cursor to it. */
function focusWritingLine(day: DayKey) {
  const field = document.querySelector<HTMLInputElement>(`[data-day="${day}"] input[aria-label="Nova anotação"]`)
  field?.focus()
  field?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

/**
 * The day's page, as a sheet of the dot-grid notebook: the date at the top, what the other apps bring
 * for the day (workouts, habits, bills), the bullets written, the next empty line to write on, and the
 * day's reflection at the bottom. Above it, the week, a dot per bullet; on the computer, the month and
 * what the other apps bring sit beside it. Swiping sideways turns the page to the day before or after;
 * the Hoje tab brings back today.
 */
export default function TodayPage() {
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { hideDone } = useSettings()
  // The app's shortcut ("Anotar") opens here with the field ready.
  const quickNote = params.get('anotar') === '1'
  // Another screen (a day of the month's calendar) opens a day as ?dia=AAAA-MM-DD.
  const asked = params.get('dia')
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today
  const turn = useCallback(
    (next: DayKey) =>
      setParams(
        (now) => {
          const params = new URLSearchParams(now)
          if (next === today) params.delete('dia')
          else params.set('dia', next)
          return params
        },
        { replace: true },
      ),
    [today, setParams],
  )
  const drawDay = useCallback(
    (key: DayKey) => <DayPaper day={key} today={today} autoFocus={quickNote && key === today} />,
    [today, quickNote],
  )

  return (
    <Page
      title={day === today ? 'Hoje' : relativeDay(day, today)}
      subtitle={`Semana ${getWeek(parseDay(day), { weekStartsOn: WEEK_STARTS_ON })}`}
      tone="today"
      wide
      actions={
        <>
          <IconButton label="Procurar" onClick={() => navigate('/busca')}>
            <Search size={19} />
          </IconButton>
          {/* Done tasks and events: shown (crossed) or left off the page. */}
          <IconButton
            label={hideDone ? 'Mostrar concluídas' : 'Ocultar concluídas'}
            aria-pressed={!!hideDone}
            onClick={() => void updateSettings(() => ({ hideDone: !hideDone }))}
          >
            {hideDone ? <EyeOff size={19} /> : <Eye size={19} />}
          </IconButton>
          {/* On the computer, as in the family's screens: the day's note and a new bullet, as buttons. */}
          <Button className="hidden lg:inline-flex" onClick={() => openDailyNote(day)}>
            Nota do dia
          </Button>
          <Button variant="primary" className="hidden lg:inline-flex" onClick={() => focusWritingLine(day)}>
            Novo registro
          </Button>
        </>
      }
    >
      <WeekStrip day={day} today={today} onPick={turn} />
      <div className="lg:flex">
        <div className="min-w-0 lg:flex-1">
          <DayPager date={day} onChange={turn}>
            {drawDay}
          </DayPager>
        </div>
        {/* Above the pager (a page turning slides under it, not over it), and down the whole row. */}
        <aside aria-label="Ao lado do dia" className="relative z-10 hidden w-[360px] shrink-0 bg-plane pl-5 lg:block">
          <div className="sticky top-8 flex flex-col gap-4">
            <MonthBlock day={day} today={today} onPick={turn} />
            <OthersBlock day={day} today={today} />
          </div>
        </aside>
      </div>
    </Page>
  )
}

/** One day's sheet. Every block on it is a whole number of the grid's rows, so the lines stay on the dots. */
function DayPaper({ day, today, autoFocus }: { day: DayKey; today: DayKey; autoFocus: boolean }) {
  const page: JournalPage = { log: 'daily', date: day }
  const entries = usePage(page)
  const settings = useSettings()
  const holiday = holidayOn(day, holidaySettings(settings.holidays))
  const { hideDone } = settings
  // The repeating bullets of today, or of a day ahead being planned, are written on its page. A day
  // that passed keeps what it had.
  useEffect(() => {
    if (day >= today) void ensureRepeats(day)
  }, [day, today])
  return (
    <article className="paper min-h-[calc(var(--g)*22)]" aria-label={formatDay(day)} data-day={day}>
      {/* Two rows of the grid: the day's number, big, in the orange, and the weekday and the month beside it. */}
      <header className="mb-(--g) flex h-[calc(var(--g)*2)] items-center gap-2.5">
        <span className="-ml-1 bg-paper px-1 font-display text-[46px] leading-none font-bold text-accent-ink tabular-nums">
          {Number(day.slice(8))}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex w-fit max-w-full items-baseline gap-2 bg-paper pr-1.5 pl-1 font-display text-xl leading-tight font-semibold">
            <span className="truncate first-letter:uppercase">{formatDay(day, 'EEEE')}</span>
            {day === today && <span className="shrink-0 font-sans text-xs font-semibold tracking-[0.06em] text-accent-ink uppercase">hoje</span>}
          </h2>
          <p className="w-fit max-w-full truncate bg-paper pr-1.5 pl-1 text-[13px] text-ink-2">
            {formatDay(day, "MMMM 'de' yyyy")}
            {holiday && <span className="text-app-note"> · feriado: {holiday.name}</span>}
          </p>
        </div>
        <DailyNoteButton day={day} className="lg:hidden" />
      </header>
      <LinkedLines day={day} today={today} />
      <Bullets page={page} entries={entries} empty="" />
      <QuickAdd key={day} page={page} autoFocus={autoFocus} />
      {/* Hiding what's done hides the day's reflection too: the page keeps only what's still to do. */}
      {!hideDone && (
        <div className="mt-(--g)">
          <ReflectionCard page={{ date: day }} title="Reflexão do dia" onPaper />
        </div>
      )}
    </article>
  )
}
