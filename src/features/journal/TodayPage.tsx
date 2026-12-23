import { Eye, EyeOff, Leaf, Search } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { DayPager } from '../../components/DayPager'
import type { PagerDrag } from '../../components/SwipePager'
import { IconButton, Page, SkeletonLines } from '../../components/ui'
import { usePage, useSettings, useSettingsOnceRead } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { holidayOn, holidaySettings } from '../../lib/holidays'
import { formatDay, relativeDay, shiftDay, type DayKey } from '../../lib/dates'
import { useToday } from '../../lib/useToday'
import { LinkedLines, useLinked } from '../linked/LinkedLines'
import { Bullets } from './Bullets'
import { CopyPageButton } from './CopyPageButton'
import { MonthBlock, OthersBlock } from './DayAside'
import type { JournalPage } from './logic'
import { ReflectionCard } from './Reflection'
import { ensureRepeats } from './store'
import { WeekStrip } from './WeekStrip'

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
  // While a sideways drag is more than halfway to the next day, the week strip already marks that day
  // (and shows its week). Kept with the day it started from, so once the day changes it's let go.
  const [preview, setPreview] = useState<{ from: DayKey; to: DayKey }>()
  const dragging = useCallback(
    (drag: PagerDrag<DayKey>) => {
      const to = drag.to !== undefined && drag.fraction >= 0.5 ? drag.to : undefined
      setPreview((now) => (to === undefined ? undefined : now?.from === day && now.to === to ? now : { from: day, to }))
    },
    [day],
  )
  const marked = preview?.from === day ? preview.to : day
  const drawDay = useCallback(
    (key: DayKey) => <DayPaper day={key} today={today} autoFocus={quickNote && key === today} />,
    [today, quickNote],
  )

  return (
    <Page
      title={day === today ? 'Hoje' : day === shiftDay(today, 1) ? 'Amanhã' : relativeDay(day, today)}
      tone="today"
      wide
      actions={
        <>
          <CopyPageButton page={{ log: 'daily', date: day }} title={formatDay(day, "EEEE, d 'de' MMMM 'de' yyyy")} reflectionId={`day:${day}`} hideDone={!!hideDone} />
          <IconButton label="Procurar" onClick={() => navigate('/busca')}>
            <Search size={19} />
          </IconButton>
          {/* Modo zen: the day's tasks alone on the screen. */}
          <IconButton label="Modo zen" onClick={() => navigate(day === today ? '/zen' : `/zen?dia=${day}`)}>
            <Leaf size={19} />
          </IconButton>
          {/* Done tasks and events: shown (crossed) or left off the page. */}
          <IconButton
            label={hideDone ? 'Mostrar concluídas' : 'Ocultar concluídas'}
            aria-pressed={!!hideDone}
            onClick={() => void updateSettings(() => ({ hideDone: !hideDone }))}
          >
            {hideDone ? <EyeOff size={19} /> : <Eye size={19} />}
          </IconButton>
        </>
      }
      bar={<WeekStrip day={marked} today={today} onPick={turn} />}
    >
      <div className="flex flex-1 flex-col lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col">
          <DayPager date={day} onChange={turn} onDrag={dragging}>
            {drawDay}
          </DayPager>
        </div>
        {/* Above the pager (a page turning slides under it, not over it), and down the whole row. */}
        <aside aria-label="Ao lado do dia" className="relative z-10 hidden w-[360px] shrink-0 bg-plane pl-5 lg:block">
          <div className="sticky top-[calc(var(--page-head,6rem)+6rem)] flex flex-col gap-4">
            <MonthBlock day={day} today={today} onPick={turn} />
            <OthersBlock day={day} today={today} />
          </div>
        </aside>
      </div>
    </Page>
  )
}

/** The longest a day's bullets wait for what comes above them. */
const LINKED_WAIT_MS = 600

/** One day's sheet. Every block on it is a whole number of the grid's rows, so the lines stay on the dots. */
function DayPaper({ day, today, autoFocus }: { day: DayKey; today: DayKey; autoFocus: boolean }) {
  const page: JournalPage = { log: 'daily', date: day }
  const entries = usePage(page)
  const settings = useSettingsOnceRead()
  const holiday = holidayOn(day, holidaySettings(settings?.holidays))
  const hideDone = !!settings?.hideDone
  // The bullets come in once everything above them is known (the other apps' lines, folded or not), already in
  // their place, instead of coming in first and being pushed from it.
  const linked = useLinked(day, today)
  const read = settings !== undefined && linked !== undefined
  const [settled, setSettled] = useState(false)
  useLayoutEffect(() => {
    if (settled) return
    if (read && entries !== undefined) return setSettled(true)
    // The phone's calendar may take its time: the page doesn't wait for it longer than this.
    const timer = setTimeout(() => setSettled(true), LINKED_WAIT_MS)
    return () => clearTimeout(timer)
  }, [settled, read, entries])
  // The repeating bullets of today, or of a day ahead being planned, are written on its page. A day
  // that passed keeps what it had.
  useEffect(() => {
    if (day >= today) void ensureRepeats(day)
  }, [day, today])
  return (
    <article className="paper flex-1" aria-label={formatDay(day)} data-day={day}>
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
      </header>
      {settled ? (
        <>
          <LinkedLines day={day} today={today} />
          <Bullets page={page} entries={entries} empty="" adder={{ autoFocus }} hideDone={hideDone} />
        </>
      ) : (
        <SkeletonLines lines={3} />
      )}
      {/* Hiding what's done hides the day's reflection too: the page keeps only what's still to do. */}
      {settled && !hideDone && (
        <div className="mt-(--g)">
          <ReflectionCard page={{ date: day }} title="Reflexão do dia" onPaper />
        </div>
      )}
    </article>
  )
}
