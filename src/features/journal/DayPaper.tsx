import { useEffect, useLayoutEffect, useState } from 'react'
import { SkeletonLines, cx } from '../../components/ui'
import { usePage, useSettingsOnceRead } from '../../db/hooks'
import { formatDay, type DayKey } from '../../lib/dates'
import { holidayOn, holidaySettings } from '../../lib/holidays'
import { useWide } from '../../lib/useWide'
import { LinkedLines, useLinked } from '../linked/LinkedLines'
import { REFLECTION_LINE } from './address'
import { Bullets } from './Bullets'
import type { JournalPage } from './logic'
import { ReflectionCard } from './Reflection'
import { ensureRepeats } from './store'

/** The longest a day's bullets wait for what comes above them. */
const LINKED_WAIT_MS = 600

/** One day's sheet. Every block on it is a whole number of the grid's rows, so the lines stay on the dots. */
export function DayPaper({
  day,
  today,
  autoFocus,
  line,
  lineStays,
  columns,
}: {
  day: DayKey
  today: DayKey
  autoFocus?: boolean
  /** The bullet it is opened at from the search, or REFLECTION_LINE (see Bullets). */
  line?: string
  /** It is beside the search, where a page opens by itself as one types. */
  lineStays?: boolean
  /**
   * On the computer the sheet has two columns (the day's own screen, which gives it the window's width): the day's
   * own bullets in the first, and what the other apps bring in the second, always there. A day the other apps
   * bring nothing to keeps one column, and so does the phone.
   */
  columns?: boolean
}) {
  const page: JournalPage = { log: 'daily', date: day }
  // The repeating bullets of today, or of a day ahead being planned, are written on its page. A day that passed keeps
  // what it had. Beside the search, looking at the page writes nothing: they show there as they will be, and are
  // written once it is touched.
  const repeating = day >= today
  const entries = usePage(page, repeating && lineStays)
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    if (repeating && (!lineStays || touched)) void ensureRepeats(day)
  }, [day, repeating, lineStays, touched])
  const touch = lineStays && !touched ? () => setTouched(true) : undefined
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
  // By what the other apps bring, not by what of it shows: checking off the last habit with what's done hidden
  // doesn't send the day's bullets across the sheet.
  const wide = useWide()
  const beside = !!columns && wide && !!linked?.length
  return (
    <article className="paper flex-1" aria-label={formatDay(day)} data-day={day} onPointerDownCapture={touch} onFocusCapture={touch}>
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
        // The same two boxes with one column or two, so a line being written stays when the sheet changes shape.
        // The other apps' lines come first, on top of the bullets with one column; with two, they go to the right.
        <div className={cx(beside && 'lg:g-cols')}>
          <div className={cx('min-w-0', beside && 'lg:order-last')}>
            <LinkedLines day={day} today={today} fixed={beside} />
          </div>
          <div className={cx('min-w-0', beside && 'lg:pr-[calc(var(--g)*2)]')}>
            <Bullets page={page} entries={entries} empty="" adder={{ autoFocus }} hideDone={hideDone} line={line} lineStays={lineStays} />
            {/* Hiding what's done hides the day's reflection too: the page keeps only what's still to do. (Not one
                the search opened the page at.) */}
            {(!hideDone || line === REFLECTION_LINE) && (
              <div className="mt-(--g)">
                <ReflectionCard page={{ date: day }} title="Reflexão do dia" onPaper found={line === REFLECTION_LINE} foundStays={lineStays} />
              </div>
            )}
          </div>
        </div>
      ) : (
        <SkeletonLines lines={3} />
      )}
    </article>
  )
}
