import { useId } from 'react'
import { cx } from './ui'

/**
 * A row of stops to slide along (a strength, a size): the name of the one chosen beside it. Each stop
 * the finger reaches is a choice (`onChange`), so what it does can be felt or seen at once.
 */
export function StopSlider<T extends string>({
  label,
  value,
  stops,
  onChange,
  className,
}: {
  label: string
  value: T
  stops: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  className?: string
}) {
  const id = useId()
  const index = Math.max(0, stops.findIndex((stop) => stop.value === value))
  const known = stops.some((stop) => stop.value === value)
  return (
    <div className={cx('flex items-center gap-3', className)}>
      <input
        id={id}
        type="range"
        min={0}
        max={stops.length - 1}
        step={1}
        value={index}
        aria-label={label}
        aria-valuetext={known ? stops[index].label : undefined}
        onChange={(event) => {
          const next = stops[Number(event.currentTarget.value)]
          if (next && next.value !== value) onChange(next.value)
        }}
        className="h-8 min-w-0 flex-1 cursor-pointer accent-(--accent)"
      />
      <label htmlFor={id} className="w-16 shrink-0 text-right text-sm text-ink-2 tabular-nums">
        {known ? stops[index].label : '—'}
      </label>
    </div>
  )
}
