import { useLayoutEffect, useRef, useState } from 'react'
import { cx } from '../../components/ui'
import type { Entry } from '../../db/types'
import { plainText } from './inline'
import { bulletSign, pageLines } from './logic'

/** A day's bullets in the order its page shows them, for a summary of the day. */
export const summaryLines = (entries: Entry[]): Entry[] => pageLines(entries).map((line) => line.entry)

/** One bullet in a summary: its sign, its time and its text, grey once it's closed. */
/** `hideTime` leaves the time out where there's only room for a word or two (a day of the weeks). */
export function SummaryItem({ entry, hideTime, className }: { entry: Entry; hideTime?: boolean; className?: string }) {
  const closed = entry.status !== 'open'
  return (
    <span className={cx('flex min-w-0 items-baseline gap-1', closed && 'text-muted', className)}>
      <span aria-hidden className={cx('shrink-0', !closed && entry.type !== 'note' && 'text-accent-ink')}>
        {bulletSign(entry)}
      </span>
      <span className={cx('min-w-0 truncate', entry.status === 'cancelled' && 'line-through')}>
        {entry.time && !hideTime && <span className="mr-1 tabular-nums text-ink-2">{entry.time}</span>}
        {plainText(entry.text)}
      </span>
    </span>
  )
}

const GAP = 12

/**
 * A day's bullets on one line: as many as fit, each cut short when it's long, and "+N" for the rest.
 * Every bullet is laid out once out of sight to know its width; the line then shows the ones that fit.
 */
export function FitRow({ entries, className }: { entries: Entry[]; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const ruler = useRef<HTMLSpanElement>(null)
  const [fits, setFits] = useState(entries.length)
  const ids = entries.map((e) => `${e.id}:${e.status}:${e.text}:${e.time ?? ''}`).join('|')

  useLayoutEffect(() => {
    const element = box.current
    const measure = ruler.current
    if (!element || !measure) return
    const place = () => {
      const room = element.clientWidth
      const widths = Array.from(measure.querySelectorAll<HTMLElement>('[data-fit-item]'), (item) => item.offsetWidth)
      const more = measure.querySelector<HTMLElement>('[data-fit-more]')?.offsetWidth ?? 24
      let used = 0
      let count = 0
      for (const width of widths) {
        const rest = count + 1 < widths.length ? more + GAP : 0
        if (used + width + rest > room) break
        used += width + GAP
        count += 1
      }
      // With room left, one more shows cut short ("Mercado…"), so the line doesn't end half empty.
      if (count < widths.length) {
        const rest = count + 1 < widths.length ? more + GAP : 0
        if (room - used - rest >= 64) count += 1
      }
      // At least one bullet shows, cut short, when there are any.
      setFits(widths.length > 0 ? Math.max(1, count) : 0)
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ids])

  const hidden = entries.length - fits
  return (
    <span ref={box} className={cx('relative flex min-w-0 flex-1 items-baseline overflow-hidden', className)} style={{ gap: GAP }}>
      <span ref={ruler} aria-hidden className="invisible absolute top-0 left-0 flex w-max whitespace-nowrap" style={{ gap: GAP }}>
        {entries.map((entry) => (
          <span key={entry.id} data-fit-item className="max-w-[14em] shrink-0">
            <SummaryItem entry={entry} />
          </span>
        ))}
        <span data-fit-more className="shrink-0 text-xs">
          +{entries.length}
        </span>
      </span>
      {entries.slice(0, fits).map((entry, index) => (
        <SummaryItem key={entry.id} entry={entry} className={index === fits - 1 ? 'shrink' : 'max-w-[14em] shrink-0'} />
      ))}
      {hidden > 0 && <span className="shrink-0 text-xs font-medium text-muted">+{hidden}</span>}
    </span>
  )
}
