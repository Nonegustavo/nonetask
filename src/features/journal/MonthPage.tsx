import { CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { MonthNav } from '../../components/MonthNav'
import { Card, Columns, Page, SkeletonLines, Stack } from '../../components/ui'
import { useMonths, usePage } from '../../db/hooks'
import type { Entry } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { dayOfMonth, daysInMonth, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { Bullets } from './Bullets'
import type { JournalPage } from './logic'
import { QuickAdd } from './QuickAdd'
import { ReflectionCard } from './Reflection'

/** The month at a glance: each day with its events, and the month's own task list. */
export default function MonthPage() {
  const today = useToday()
  const [month, setMonth] = useState(() => monthOf(today))
  const page: JournalPage = { log: 'monthly', month }
  const tasks = usePage(page)
  const days = useMonths('daily', month, month)

  return (
    <Page title="Mês" icon={CalendarDays} tone="month" wide>
      <MonthNav month={month} onChange={setMonth} />
      <Columns>
        <Stack>
          <Card title="Tarefas do mês">
            <div className="space-y-3">
              <QuickAdd key={month} page={page} placeholder="Tarefa do mês…" />
              <Bullets page={page} entries={tasks} empty="Nenhuma tarefa para o mês ainda." />
            </div>
          </Card>
          <ReflectionCard page={{ month }} title="Reflexão do mês" />
        </Stack>
        <Stack>
          <Card title="Calendário">
            {days ? <Calendar month={month} today={today} entries={days} /> : <SkeletonLines lines={6} />}
          </Card>
        </Stack>
      </Columns>
    </Page>
  )
}

/** One line per day: its events, or else how many tasks it has. */
function Calendar({ month, today, entries }: { month: string; today: string; entries: Entry[] }) {
  const byDay = new Map<string, Entry[]>()
  for (const entry of entries) if (entry.date) byDay.set(entry.date, [...(byDay.get(entry.date) ?? []), entry])
  return (
    <ol className="divide-y divide-line">
      {Array.from({ length: daysInMonth(month) }, (_, i) => {
        const day = dayOfMonth(month, i + 1)
        const rows = byDay.get(day) ?? []
        const events = rows.filter((e) => e.type === 'event').sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))
        const open = rows.filter((e) => e.type === 'task' && e.status === 'open').length
        return (
          <li key={day} className="flex gap-3 py-1.5 text-sm">
            <span className={day === today ? 'w-14 shrink-0 font-semibold text-accent-ink' : 'w-14 shrink-0 text-ink-2'}>
              {formatDay(day, 'd EEEEEE')}
            </span>
            <span className="min-w-0 flex-1">
              {events.map((e) => (
                <span key={e.id} className="block truncate">
                  ○ {e.time && <span className="tabular-nums text-ink-2">{e.time} </span>}
                  {e.text}
                </span>
              ))}
              {open > 0 && (
                <span className="text-muted">
                  {open} {open === 1 ? 'tarefa aberta' : 'tarefas abertas'}
                </span>
              )}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
