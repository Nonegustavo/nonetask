import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { AppIcon } from '../../components/AppIcon'
import { useGridSnap } from '../../components/gridSnap'
import { useToast } from '../../components/Toast'
import { cx, Pending } from '../../components/ui'
import { CalendarDays, ChevronRight } from 'lucide-react'
import { useSettingsOnceRead } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { db } from '../../db/schema'
import type { DayKey } from '../../db/types'
import { feedback } from '../../lib/haptics'
import { Sign, signShape } from '../journal/Sign'
import { useDeviceEvents } from '../calendar/device'
import { hiddenWithDone, linkedItems, mirrorOf, type LinkedItem } from './items'
import { toggleBill, toggleHabit } from './sync'

/** Everything the other apps put on a day; undefined while loading. */
export function useLinked(day: DayKey, today: DayKey): LinkedItem[] | undefined {
  const rows = useLiveQuery(() => db.mirror.toArray(), [])
  const events = useDeviceEvents(day)
  return useMemo(() => (rows && events ? linkedItems(day, today, mirrorOf(rows), events) : undefined), [rows, day, today, events])
}

const SOURCE_NAME = { workout: 'NoneFit', habit: 'NoneFit', bill: 'NoneCash', calendar: 'Google Agenda' } as const
const SOURCE_COLOR = { workout: 'text-app-fit', habit: 'text-app-fit', bill: 'text-app-cash', calendar: 'text-ink-2' } as const

/**
 * The day's workouts, habits and bills, written on the page as bullets of their own, each with the icon of the
 * app it comes from right after its sign. Checking a habit or a bill here checks it in its app too. A line on top
 * folds them away (on every day, kept in the settings) or brings them back; folded, it says how many there are
 * and how many are still open.
 *
 * `fixed`: they have a column of their own (the day's page on the computer), where they are always there, with no
 * line to fold them away.
 */
export function LinkedLines({ day, today, fixed }: { day: DayKey; today: DayKey; fixed?: boolean }) {
  const all = useLinked(day, today)
  const settings = useSettingsOnceRead()
  const { hideDone, linkedFolded } = settings ?? {}
  const items = hideDone ? all?.filter((item) => !hiddenWithDone(item.state)) : all
  const toast = useToast()
  // Not before knowing whether they are folded: drawn open and then folding, they slid the page's bullets up.
  if (!items || !settings) return <Pending />
  if (items.length === 0) {
    // All of them done, and what's done left off the page: their column says so instead of standing empty.
    return fixed && all?.length ? <p className="g-line pl-[calc(var(--g)*2)] text-muted">Nada aberto nos outros apps.</p> : null
  }

  async function toggle(item: LinkedItem) {
    if (!item.action) return
    feedback('linked')
    const action = item.action
    const done =
      action.kind === 'habit' ? await toggleHabit(action.habitId, action.date) : await toggleBill(action.billId, action.month, today)
    const message =
      action.kind === 'habit'
        ? done
          ? 'Hábito feito, também no NoneFit.'
          : 'Hábito desmarcado, também no NoneFit.'
        : done
          ? 'Conta paga, também no NoneCash.'
          : 'Pagamento desfeito, também no NoneCash.'
    toast({ message })
  }

  const rows = items.map((item) => <LinkedRow key={item.key} item={item} onToggle={() => void toggle(item)} />)
  if (fixed) {
    return (
      <section aria-label="Dos outros apps">
        <ul>{rows}</ul>
      </section>
    )
  }

  const open = items.filter((item) => item.state === 'open' || item.state === 'late').length
  return (
    <section aria-label="Dos outros apps" className="mb-(--g)">
      <button
        type="button"
        aria-expanded={!linkedFolded}
        onClick={() => void updateSettings((now) => ({ linkedFolded: !now.linkedFolded }))}
        className="g-line flex w-full items-center text-left text-sm text-ink-2 hover:text-ink"
      >
        <span className="g-cell flex items-center justify-center">
          <ChevronRight
            size={16}
            aria-hidden
            className={cx('transition-transform duration-200 ease-out', !linkedFolded && 'rotate-90')}
          />
        </span>
        <span className="bg-paper pr-1.5">
          {items.some((item) => item.source === 'calendar') && 'Agenda, '}
          <span className="text-app-fit">Fit</span> e <span className="text-app-cash">Cash</span>
          {linkedFolded && (
            <span className="animate-fade text-muted">
              {' '}
              · {items.length} {items.length === 1 ? 'item' : 'itens'}
              {open > 0 && `, ${open} ${open === 1 ? 'aberto' : 'abertos'}`}
            </span>
          )}
        </span>
      </button>
      {/* The lines slide shut and open (the row's height eases between nothing and all of them). */}
      <div
        className="grid transition-[grid-template-rows,opacity] duration-200 ease-out"
        style={{ gridTemplateRows: linkedFolded ? '0fr' : '1fr', opacity: linkedFolded ? 0 : 1 }}
        inert={linkedFolded}
        aria-hidden={linkedFolded}
      >
        <ul className="min-h-0 overflow-hidden">{rows}</ul>
      </div>
    </section>
  )
}

/** The app a line comes from: the family's clipboard in the app's color, or a calendar for the phone's own. */
function SourceIcon({ source }: { source: LinkedItem['source'] }) {
  if (source === 'calendar') return <CalendarDays size={18} className="text-ink-2" aria-label={SOURCE_NAME[source]} />
  return <AppIcon app={source === 'bill' ? 'cash' : 'fit'} size={18} label={SOURCE_NAME[source]} />
}

/** One line from another app; a whole number of squares tall, so a long one keeps the lines under it on the dots. */
function LinkedRow({ item, onToggle }: { item: LinkedItem; onToggle: () => void }) {
  const { row, content } = useGridSnap<HTMLLIElement, HTMLParagraphElement>()
  const closed = item.state !== 'open' && item.state !== 'late'
  // An open line from another app has its sign in that app's color (green NoneFit, yellow NoneCash; the
  // calendar's in the ink's).
  const own = SOURCE_COLOR[item.source]
  const sign = (
    <Sign shape={signShape(item.type, item.state === 'done' ? 'done' : item.state === 'skipped' ? 'skipped' : 'open')} />
  )
  return (
    <li ref={row} className="g-line flex items-start">
      {item.action ? (
        <button
          type="button"
          aria-label={item.state === 'done' ? `Reabrir: ${item.text}` : `Concluir: ${item.text}`}
          onClick={onToggle}
          className={cx('g-cell rounded-md hover:bg-surface-2', item.state === 'done' ? 'text-muted' : own)}
        >
          {sign}
        </button>
      ) : (
        <span className={cx('g-cell', closed ? 'text-muted' : own)}>{sign}</span>
      )}
      {/* The app's icon fills the square after the sign, so the time and the words start on the next dot. The line
          through a habit set aside goes on over it, from the sign to the words. */}
      <span
        title={`Vem do ${SOURCE_NAME[item.source]}`}
        className={cx(
          'g-cell relative flex items-center justify-center',
          item.state === 'skipped' && 'text-muted after:absolute after:inset-x-0 after:top-1/2 after:h-[1.5px] after:-translate-y-1/2 after:bg-current',
        )}
      >
        <span className={cx('flex', closed && 'opacity-50')}>
          <SourceIcon source={item.source} />
        </span>
      </span>
      <p ref={content} className={cx('g-line min-w-0 flex-1', closed && 'text-muted')}>
        <span className={cx(item.state === 'skipped' && 'strike')}>
          {item.time && <span className="mr-1.5 text-sm leading-none tabular-nums text-ink-2">{item.time}</span>}
          <span>{item.text}</span>
        </span>
        {item.detail && <span className="ml-1.5 text-sm text-ink-2">{item.detail}</span>}
        {item.state === 'late' && <span className="ml-1.5 text-sm font-medium text-[var(--critical)]">atrasada</span>}
        {item.state === 'missed' && <span className="ml-1.5 text-sm text-muted">não feito</span>}
      </p>
    </li>
  )
}
