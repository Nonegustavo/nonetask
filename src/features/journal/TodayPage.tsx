import { ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button, Card, IconButton, Page } from '../../components/ui'
import { usePage } from '../../db/hooks'
import { formatDay, relativeDay, shiftDay } from '../../lib/dates'
import { useToday } from '../../lib/useToday'
import { Bullets } from './Bullets'
import type { JournalPage } from './logic'
import { QuickAdd } from './QuickAdd'
import { ReflectionCard } from './Reflection'

/** The day's page: what's to do, what happens and what's worth noting, written fast. */
export default function TodayPage() {
  const today = useToday()
  const [params] = useSearchParams()
  // The app's shortcut ("Anotar") opens here with the field ready.
  const quickNote = params.get('anotar') === '1'
  const [picked, setPicked] = useState<string>()
  const day = picked ?? today
  const page: JournalPage = { log: 'daily', date: day }
  const entries = usePage(page)

  return (
    <Page
      title={day === today ? 'Hoje' : relativeDay(day, today)}
      subtitle={formatDay(day)}
      icon={NotebookPen}
      tone="today"
      actions={
        <>
          <IconButton label="Dia anterior" onClick={() => setPicked(shiftDay(day, -1))}>
            <ChevronLeft size={20} />
          </IconButton>
          {day !== today && (
            <Button size="sm" onClick={() => setPicked(undefined)}>
              Hoje
            </Button>
          )}
          <IconButton label="Próximo dia" onClick={() => setPicked(shiftDay(day, 1))}>
            <ChevronRight size={20} />
          </IconButton>
        </>
      }
    >
      <Card className="dot-grid">
        <div className="space-y-3">
          <QuickAdd key={day} page={page} autoFocus={quickNote} />
          <Bullets page={page} entries={entries} empty="Página em branco. Anote a primeira coisa do dia." />
        </div>
      </Card>
      <ReflectionCard page={{ date: day }} title="Reflexão do dia" />
    </Page>
  )
}
