import { Eye, EyeOff } from 'lucide-react'
import { Navigate, useParams } from 'react-router'
import { IconButton, Page } from '../../components/ui'
import { usePage, useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { MonthKey } from '../../db/types'
import { monthLabel, monthOf } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { originName, searchOrigin } from '../search/session'
import { useAskedLine, useSearchBack } from '../search/way'
import { REFLECTION_LINE } from './address'
import { Bullets } from './Bullets'
import { CopyPageButton } from './CopyPageButton'
import { ReflectionCard } from './Reflection'
import { reflectionId } from './store'

/**
 * A month on a page of its own: its list and its reflection. No menu leads to it. The search opens it, for the
 * months that Futuro doesn't have (the ones gone by) and for a month's reflection, which Futuro doesn't show; and so
 * does a collection's "Aparece em", for a bullet of a list gone by.
 */
export default function MonthPage() {
  const { month = '' } = useParams()
  const search = useSearchBack()
  const origin = searchOrigin()
  const { line, letGo } = useAskedLine()
  const { hideDone } = useSettings()
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return <Navigate to="/futuro" replace />
  return (
    <Page
      title={monthLabel(month)}
      wide="full"
      back={search ?? { to: origin, label: originName(origin) }}
      actions={
        <>
          <CopyPageButton page={{ log: 'monthly', month }} title={monthLabel(month)} reflectionId={reflectionId({ month })} hideDone={!!hideDone} />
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
    >
      <MonthPaper month={month} line={line} />
    </Page>
  )
}

/** The month's sheet: its list and, once the month has passed (or when it is what was asked for), its reflection. */
export function MonthPaper({ month, line, lineStays }: { month: MonthKey; line?: string; lineStays?: boolean }) {
  const today = useToday()
  const entries = usePage({ log: 'monthly', month })
  const { hideDone } = useSettings()
  const asked = line === REFLECTION_LINE
  return (
    <article className="paper flex-1" aria-label={monthLabel(month)}>
      <Bullets page={{ log: 'monthly', month }} entries={entries} empty="" adder={{ placeholder: 'Para este mês…' }} line={line} lineStays={lineStays} />
      {(asked || (month < monthOf(today) && !hideDone)) && (
        <div className="mt-(--g)">
          <ReflectionCard page={{ month }} title={`Reflexão de ${monthLabel(month).replace(/ de \d+$/, '')}`} onPaper found={asked} foundStays={lineStays} />
        </div>
      )}
    </article>
  )
}
