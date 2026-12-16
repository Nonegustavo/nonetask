import type { ReactNode } from 'react'
import { shiftDay, type DayKey } from '../lib/dates'
import { SwipePager, type PagerDrag } from './SwipePager'

/**
 * The days as pages: dragged sideways, the day follows the finger and the one before or after comes
 * in (the journal goes both ways, so tomorrow's page is there too); the arrows, and any other change
 * of `date`, slide the same way. `children` draws one day from the key it gets, not from `date`: it
 * also runs for the day coming in, and for the days before and after, drawn ahead out of sight once
 * the screen is quiet.
 */
export function DayPager({
  date,
  onChange,
  onDrag,
  className,
  children,
}: {
  date: DayKey
  onChange: (date: DayKey) => void
  /** Follows a sideways drag as it goes (the week strip marks the day it heads to). */
  onDrag?: (drag: PagerDrag<DayKey>) => void
  className?: string
  children: (day: DayKey) => ReactNode
}) {
  return (
    <SwipePager
      value={date}
      neighbor={(day, side) => shiftDay(day, side)}
      // Day keys (yyyy-MM-dd) sort as text.
      compare={(a, b) => a.localeCompare(b)}
      onChange={onChange}
      onDrag={onDrag}
      className={className}
      ahead
    >
      {children}
    </SwipePager>
  )
}
