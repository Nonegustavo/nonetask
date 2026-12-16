import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useTheme } from '../../components/Layout'
import { cx } from '../../components/ui'
import { usePage, useSettings } from '../../db/hooks'
import type { Entry } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { feedback } from '../../lib/haptics'
import { useToday } from '../../lib/useToday'
import { pageLines, type JournalPage } from '../journal/logic'
import { Sign, signShape } from '../journal/Sign'
import { toggleDone } from '../journal/store'
import type { LinkedItem } from '../linked/items'
import { useLinked } from '../linked/LinkedLines'
import { toggleBill, toggleHabit } from '../linked/sync'
import { isDoubleTap, zenLines, zenLinked, type Tap } from './zen'

/** How long the way out is shown when the screen opens, before it fades. */
const HINT_MS = 2600

/**
 * Modo zen: the day's tasks and nothing else on the screen, no menu, no header, no grid. Tapping a task
 * checks it off (or opens it again). The way out isn't on the screen: a double tap on the empty space,
 * Esc on the computer, or the phone's back. It says so for a moment when it opens, then fades.
 * Whether the other apps' lines (NoneFit, NoneCash) come too is in Ajustes > Diário (off by default).
 */
export default function ZenPage() {
  useTheme()
  const today = useToday()
  const [params] = useSearchParams()
  const asked = params.get('dia')
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today
  const page: JournalPage = { log: 'daily', date: day }
  const entries = usePage(page)
  const { hideDone, zenLinked: withLinked } = useSettings()
  const linked = useLinked(day, today)
  const tasks = entries ? zenLines(pageLines(entries), !!hideDone) : undefined
  const others = withLinked && linked ? zenLinked(linked, !!hideDone) : []

  const navigate = useNavigate()
  const { key } = useLocation()
  const leave = useRef(() => {})
  // Back where it came from (the day's page, on the day it showed); opened straight here, to that day.
  leave.current = () => {
    if (key !== 'default') navigate(-1)
    else navigate(day === today ? '/' : `/?dia=${day}`, { replace: true })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') leave.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // The screen opens at its top, like any other.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const [hint, setHint] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setHint(false), HINT_MS)
    return () => clearTimeout(timer)
  }, [])
  const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches

  // A double tap on the empty space (not on a task) leaves.
  const lastTap = useRef<Tap>(undefined)
  function tapped(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button')) {
      lastTap.current = undefined
      return
    }
    const tap = { x: event.clientX, y: event.clientY, at: event.timeStamp }
    if (isDoubleTap(lastTap.current, tap)) {
      lastTap.current = undefined
      leave.current()
    } else lastTap.current = tap
  }

  const loading = tasks === undefined
  const empty = !loading && tasks.length === 0 && others.length === 0

  return (
    <div
      data-tone="today"
      onPointerUp={tapped}
      className="flex min-h-dvh touch-manipulation flex-col bg-plane px-6 pt-[max(env(safe-area-inset-top),2rem)] pb-[max(env(safe-area-inset-bottom),2rem)] select-none [-webkit-touch-callout:none]"
    >
      <h1 className="sr-only">Modo zen, {formatDay(day)}</h1>
      {/* Only for the keyboard and screen readers: it shows when Tab reaches it. */}
      <button
        type="button"
        onClick={() => leave.current()}
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-4 focus-visible:left-4 focus-visible:rounded-md focus-visible:bg-surface focus-visible:px-3 focus-visible:py-2 focus-visible:text-sm"
      >
        Sair do modo zen
      </button>
      <div className={cx('mx-auto my-auto w-full max-w-md transition-opacity duration-500', loading ? 'opacity-0' : 'opacity-100')}>
        {empty ? (
          <p className="text-center text-lg text-ink-2">{day === today ? 'Nenhuma tarefa hoje.' : 'Nenhuma tarefa neste dia.'}</p>
        ) : (
          <ul className="space-y-1">
            {others.map((item) => (
              <LinkedTask key={item.key} item={item} today={today} />
            ))}
            {tasks?.map(({ entry, depth }) => (
              <ZenTask key={entry.id} entry={entry} depth={depth} />
            ))}
          </ul>
        )}
      </div>
      <p
        aria-live="polite"
        className={cx(
          'pointer-events-none fixed inset-x-0 bottom-[max(env(safe-area-inset-bottom),1.5rem)] text-center text-sm text-muted transition-opacity duration-700',
          hint ? 'opacity-100' : 'opacity-0',
        )}
      >
        {hint && (fine ? 'Esc ou dois cliques no vazio para sair' : 'Toque duas vezes no vazio para sair')}
      </p>
    </div>
  )
}

/** A task of the day: its sign and its text, a little larger than on the page. Tapping it checks it off. */
function ZenTask({ entry, depth }: { entry: Entry; depth: number }) {
  const done = entry.status === 'done'
  return (
    <li style={{ paddingLeft: `calc(var(--g) * ${depth})` }}>
      <button
        type="button"
        aria-label={done ? `Reabrir: ${entry.text}` : `Concluir: ${entry.text}`}
        onClick={() => {
          feedback('done')
          void toggleDone(entry.id)
        }}
        className="flex w-full items-start gap-1 rounded-lg py-1.5 text-left text-lg leading-7 transition-colors"
      >
        <span className={cx('shrink-0', done ? 'text-muted' : 'text-accent-ink')}>
          <Sign shape={signShape('task', entry.status)} />
        </span>
        <span className={cx('min-w-0 flex-1', done && 'text-muted')}>
          {entry.time && <span className="mr-2 font-display text-base tabular-nums text-ink-2">{entry.time}</span>}
          {entry.text}
        </span>
      </button>
    </li>
  )
}

/** A line from NoneFit or NoneCash, in its app's color; checking it here checks it there too. */
function LinkedTask({ item, today }: { item: LinkedItem; today: string }) {
  const done = item.state === 'done'
  const own = item.source === 'bill' ? 'text-app-cash' : 'text-app-fit'
  const action = item.action
  const content = (
    <>
      <span className={cx('shrink-0', done ? 'text-muted' : own)}>
        <Sign shape={signShape(item.type, done ? 'done' : 'open')} />
      </span>
      <span className={cx('min-w-0 flex-1', done && 'text-muted')}>
        {item.time && <span className="mr-2 font-display text-base tabular-nums text-ink-2">{item.time}</span>}
        {item.text}
        {item.state === 'late' && <span className="ml-2 text-sm font-medium text-[var(--critical)]">atrasada</span>}
      </span>
    </>
  )
  const style = 'flex w-full items-start gap-1 rounded-lg py-1.5 text-left text-lg leading-7'
  if (!action) return <li className={style}>{content}</li>
  return (
    <li>
      <button
        type="button"
        aria-label={done ? `Reabrir: ${item.text}` : `Concluir: ${item.text}`}
        onClick={() => {
          feedback('linked')
          void (action.kind === 'habit' ? toggleHabit(action.habitId, action.date) : toggleBill(action.billId, action.month, today))
        }}
        className={style}
      >
        {content}
      </button>
    </li>
  )
}
