import { Check, X } from 'lucide-react'
import { Button, Page, SkeletonCard } from '../../components/ui'
import { useReview } from '../../db/hooks'
import { feedback } from '../../lib/haptics'
import { monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { SearchButton } from '../search/SearchButton'
import { MigrateActions, whereLabel } from './EntrySheet'
import { LineText } from './Bullets'
import { SummaryItem } from './DaySummary'
import type { ReviewKind } from './logic'
import { MarkText } from './MarkControls'
import { entryMarks } from './marks'
import { ReflectionCard } from './Reflection'
import { Sign, signShape } from './Sign'
import { setStatus } from './store'

const WHY: Record<ReviewKind, string> = {
  day: 'Ficou aberta num dia que passou',
  month: 'Ficou aberta na lista de um mês que passou',
  future: 'Estava guardada para este mês',
}

/**
 * The migration ritual: what was left open comes up one at a time, and each one is done, carried on or
 * dropped. Carrying a task costs a rewrite, which is the point: what isn't worth it gets dropped.
 */
export default function ReviewPage() {
  const queue = useReview()
  const current = queue?.[0]

  return (
    <Page
      title="Revisão"
      subtitle={queue && queue.length > 0 ? `${queue.length} para decidir` : undefined}
      tone="review"
      actions={<SearchButton />}
    >
      {!queue ? (
        <SkeletonCard lines={2} />
      ) : !current ? (
        <article className="paper">
          <p className="g-line text-muted">Tudo revisado. Nada ficou para trás.</p>
        </article>
      ) : (
        <article key={current.entry.id} className="paper" aria-label="Revisão">
          <p className="g-line text-sm text-ink-2">
            {WHY[current.kind]} · {whereLabel(current.entry)}
          </p>
          <p className="g-line relative mt-[calc(var(--g)/2)] flex items-start text-lg">
            {entryMarks(current.entry).length > 0 && (
              <span aria-hidden className="g-cell absolute -left-(--g) flex items-center justify-center text-accent-ink">
                <MarkText marks={entryMarks(current.entry)} />
              </span>
            )}
            <span className="g-cell text-ink-2">
              <Sign shape={signShape(current.entry.type, current.entry.status)} />
            </span>
            <span className="min-w-0 flex-1">
              <LineText entry={current.entry} />
            </span>
          </p>
          {current.entry.migrationCount > 0 && (
            <p className="g-line pl-(--g) text-sm text-accent-ink">
              Já foi levada para frente {current.entry.migrationCount}{' '}
              {current.entry.migrationCount === 1 ? 'vez' : 'vezes'}. Ainda vale a pena?
            </p>
          )}
          {current.entry.type === 'task' && (
            <div className="mt-(--g) flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  feedback('done')
                  void setStatus(current.entry.id, 'done')
                }}
              >
                <Check size={16} /> Já fiz
              </Button>
              <Button size="sm" onClick={() => void setStatus(current.entry.id, 'cancelled')}>
                <X size={16} /> Não vale mais
              </Button>
            </div>
          )}
          <MigrateActions entry={current.entry} />
          {queue.length > 1 && (
            <section aria-label="A seguir" className="mt-(--g)">
              <h2 className="g-line text-sm font-medium text-muted">A seguir</h2>
              <ul className="text-ink-2">
                {queue.slice(1, 8).map((item) => (
                  <li key={item.entry.id} className="g-line">
                    <SummaryItem entry={item.entry} />
                  </li>
                ))}
              </ul>
              {queue.length > 8 && <p className="g-line text-sm text-muted">e mais {queue.length - 8}</p>}
            </section>
          )}
        </article>
      )}
      {queue && <Thinking />}
    </Page>
  )
}

/**
 * After deciding what was left open, the day's reflection with its question; near the turn of the month
 * (from the 25th to the 5th), the month's too: the month ending, or the one that just ended.
 */
function Thinking() {
  const today = useToday()
  const day = Number(today.slice(8, 10))
  const month = day >= 25 ? monthOf(today) : day <= 5 ? shiftMonth(monthOf(today), -1) : undefined
  return (
    <article className="paper" aria-label="Para pensar">
      <ReflectionCard page={{ date: today }} title="Reflexão de hoje" onPaper />
      {month && (
        <div className="mt-(--g)">
          <ReflectionCard page={{ month }} title={`Reflexão de ${monthLabel(month).replace(/ de \d+$/, '')}`} onPaper />
        </div>
      )}
    </article>
  )
}
