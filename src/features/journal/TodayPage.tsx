import { ChevronLeft, ChevronRight, Eye, EyeOff, NotebookPen, Search } from 'lucide-react'
import { useCallback, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { DayPager } from '../../components/DayPager'
import { Button, IconButton, Page } from '../../components/ui'
import { usePage, useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { holidayOn, holidaySettings } from '../../lib/holidays'
import { formatDay, relativeDay, shiftDay, type DayKey } from '../../lib/dates'
import { useToday } from '../../lib/useToday'
import { LinkedLines } from '../linked/LinkedLines'
import { Bullets } from './Bullets'
import { DailyNoteButton } from './NoteLink'
import type { JournalPage } from './logic'
import { QuickAdd } from './QuickAdd'
import { ReflectionCard } from './Reflection'
import { ensureRepeats } from './store'

/**
 * The day's page, as a sheet of the dot-grid notebook: the date at the top, what the other apps bring
 * for the day (workouts, habits, bills), the bullets written, the next empty line to write on, and the
 * day's reflection at the bottom. Swiping sideways turns the page to the day before or after.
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
      icon={NotebookPen}
      tone="today"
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
          <IconButton label="Dia anterior" onClick={() => turn(shiftDay(day, -1))}>
            <ChevronLeft size={20} />
          </IconButton>
          {day !== today && (
            <Button size="sm" onClick={() => turn(today)}>
              Hoje
            </Button>
          )}
          <IconButton label="Próximo dia" onClick={() => turn(shiftDay(day, 1))}>
            <ChevronRight size={20} />
          </IconButton>
        </>
      }
    >
      <DayPager date={day} onChange={turn}>
        {drawDay}
      </DayPager>
    </Page>
  )
}

/** One day's sheet. Every block on it is a whole number of the grid's rows, so the lines stay on the dots. */
function DayPaper({ day, today, autoFocus }: { day: DayKey; today: DayKey; autoFocus: boolean }) {
  const page: JournalPage = { log: 'daily', date: day }
  const entries = usePage(page)
  const holiday = holidayOn(day, holidaySettings(useSettings().holidays))
  // The repeating bullets of today, or of a day ahead being planned, are written on its page. A day
  // that passed keeps what it had.
  useEffect(() => {
    if (day >= today) void ensureRepeats(day)
  }, [day, today])
  return (
    <article className="paper min-h-[calc(var(--g)*22)]" aria-label={formatDay(day)}>
      <header className="mb-(--g)">
        <div className="flex items-start justify-between gap-2">
          <p className="g-line truncate text-sm font-medium text-muted tabular-nums">
            {formatDay(day, 'dd/MM/yyyy')}
            {holiday && <span className="text-[var(--tone-review)]"> · feriado: {holiday.name}</span>}
          </p>
          <DailyNoteButton day={day} />
        </div>
        <h2 className="g-line text-xl font-semibold tracking-tight first-letter:uppercase">
          {formatDay(day, "EEEE, d 'de' MMMM")}
          {day === today && <span className="ml-2 text-sm font-medium text-accent-ink">hoje</span>}
        </h2>
      </header>
      <LinkedLines day={day} today={today} />
      <Bullets page={page} entries={entries} empty="" />
      <QuickAdd key={day} page={page} autoFocus={autoFocus} />
      <div className="mt-(--g)">
        <ReflectionCard page={{ date: day }} title="Reflexão do dia" onPaper />
      </div>
    </article>
  )
}
