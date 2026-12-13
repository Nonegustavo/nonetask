import { CalendarRange } from 'lucide-react'
import { Card, Page } from '../../components/ui'
import { useMonths } from '../../db/hooks'
import type { Entry } from '../../db/types'
import { monthLabel, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { Bullets } from './Bullets'
import { futureMonths } from './logic'
import { QuickAdd } from './QuickAdd'

/** The months ahead: what's for later goes here, and comes back in the review when its month arrives. */
export default function FuturePage() {
  const today = useToday()
  const months = futureMonths(monthOf(today))
  const entries = useMonths('future', months[0], months.at(-1)!)

  return (
    <Page title="Futuro" subtitle="Os próximos 12 meses" icon={CalendarRange} tone="future">
      {months.map((month) => (
        <Card key={month} title={<span className="first-letter:uppercase">{monthLabel(month)}</span>}>
          <div className="space-y-3">
            <Bullets
              page={{ log: 'future', month }}
              entries={entries && entries.filter((e: Entry) => e.month === month)}
              empty="Nada guardado para este mês."
            />
            <QuickAdd page={{ log: 'future', month }} placeholder="Guardar para este mês…" />
          </div>
        </Card>
      ))}
    </Page>
  )
}
