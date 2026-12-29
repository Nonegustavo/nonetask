import { Eye, EyeOff, Leaf, Search } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { DayPager } from '../../components/DayPager'
import type { PagerDrag } from '../../components/SwipePager'
import { IconButton, Page } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { formatDay, relativeDay, shiftDay, type DayKey } from '../../lib/dates'
import { useToday } from '../../lib/useToday'
import { useAskedLine, useSearchBack, useWithSearch } from '../search/way'
import { CopyPageButton } from './CopyPageButton'
import { MonthBlock, OthersBlock } from './DayAside'
import { DayPaper } from './DayPaper'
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
  // The search opens it at a bullet (?linha=…), and has its way back above the title.
  const { line, letGo } = useAskedLine()
  const back = useSearchBack()
  const withSearch = useWithSearch()
  const turn = useCallback(
    (next: DayKey) =>
      setParams(
        (now) => {
          const params = new URLSearchParams(now)
          if (next === today) params.delete('dia')
          else params.set('dia', next)
          params.delete('linha')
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
  const lineDay = line && day
  const drawDay = useCallback(
    (key: DayKey) => <DayPaper day={key} today={today} autoFocus={quickNote && key === today} line={key === lineDay ? line : undefined} />,
    [today, quickNote, line, lineDay],
  )

  return (
    <Page
      title={day === today ? 'Hoje' : day === shiftDay(today, 1) ? 'Amanhã' : relativeDay(day, today)}
      tone="today"
      wide
      back={back}
      actions={
        <>
          <CopyPageButton page={{ log: 'daily', date: day }} title={formatDay(day, "EEEE, d 'de' MMMM 'de' yyyy")} reflectionId={`day:${day}`} hideDone={!!hideDone} />
          <IconButton label="Procurar" onClick={() => navigate('/busca')}>
            <Search size={19} />
          </IconButton>
          {/* Modo zen: the day's tasks alone on the screen. */}
          <IconButton label="Modo zen" onClick={() => navigate(withSearch(day === today ? '/zen' : `/zen?dia=${day}`), { state: { fromPage: true } })}>
            <Leaf size={19} />
          </IconButton>
          {/* Done tasks and events: shown (crossed) or left off the page. */}
          <IconButton
            label={hideDone ? 'Mostrar concluídas' : 'Ocultar concluídas'}
            aria-pressed={!!hideDone}
            onClick={() => {
              if (!hideDone && line) letGo()
              void updateSettings(() => ({ hideDone: !hideDone }))
            }}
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
