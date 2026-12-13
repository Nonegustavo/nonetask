import { Check, RotateCcw, X } from 'lucide-react'
import { Button, Card, Empty, Page, SkeletonCard } from '../../components/ui'
import { useReview } from '../../db/hooks'
import { tapFeedback } from '../../lib/haptics'
import { MigrateActions, whereLabel } from './EntrySheet'
import { bulletSign, type ReviewKind } from './logic'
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
      icon={RotateCcw}
      tone="review"
    >
      {!queue ? (
        <SkeletonCard lines={2} />
      ) : !current ? (
        <Card>
          <Empty>Tudo revisado. Nada ficou para trás.</Empty>
        </Card>
      ) : (
        <Card key={current.entry.id}>
          <p className="text-sm text-ink-2">
            {WHY[current.kind]} · {whereLabel(current.entry)}
          </p>
          <p className="mt-2 flex items-start gap-2 text-lg">
            <span aria-hidden className="font-mono text-ink-2">
              {bulletSign(current.entry)}
            </span>
            <span>
              {current.entry.time && <span className="mr-1.5 tabular-nums text-ink-2">{current.entry.time}</span>}
              {current.entry.text}
            </span>
          </p>
          {current.entry.migrationCount > 0 && (
            <p className="mt-1 text-sm text-[var(--tone-review)]">
              Já foi levada para frente {current.entry.migrationCount}{' '}
              {current.entry.migrationCount === 1 ? 'vez' : 'vezes'}. Ainda vale a pena?
            </p>
          )}
          {current.entry.type === 'task' && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  tapFeedback()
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
        </Card>
      )}
    </Page>
  )
}
