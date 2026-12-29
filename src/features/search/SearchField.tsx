import { Search, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Modal } from '../../components/Modal'
import { Button, Field, TextInput, cx } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import type { DayKey } from '../../db/types'
import { signifiersOf } from '../journal/marks'
import { FILTER_LABEL, PERIOD_LABEL, periodDays, periodLabel, toggleFilter, toggleSign, type FilterName, type Filters, type NamedPeriod, type Period } from './filters'
import { SEARCH_FIELD } from './shortcut'

/** Where the words are typed. The keyboard's search key puts it away, on the phone; on the computer Enter is the list's (SearchDesk). */
export function SearchField({ ref, value, onChange }: { ref: RefObject<HTMLInputElement | null>; value: string; onChange: (text: string) => void }) {
  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault()
        ref.current?.blur()
      }}
    >
      <Search size={18} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      {/* Not a field of type "search": Esc would empty it, and here it goes back. */}
      <TextInput
        ref={ref}
        id={SEARCH_FIELD}
        type="text"
        role="searchbox"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="Procurar em todas as páginas"
        aria-label="Procurar"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pr-11 pl-10"
      />
      {value && (
        <button
          type="button"
          aria-label="Apagar o que foi escrito"
          title="Apagar"
          onClick={() => {
            onChange('')
            ref.current?.focus()
          }}
          className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-[10px] text-muted hover:text-ink"
        >
          <X size={18} />
        </button>
      )}
    </form>
  )
}

const chip = (on: boolean) =>
  cx(
    'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition active:scale-95 lg:h-7 lg:px-2.5',
    on ? 'border-accent-ink/60 bg-accent/18 text-accent-ink' : 'border-line text-ink-2 hover:bg-surface-2 hover:text-ink',
  )

/** The filters, to put on and take off, as many as wanted: a row that goes sideways on the phone, and as many rows as it takes on the computer. */
export function FilterChips({ filters, today, onChange, className }: { filters: Filters; today: DayKey; onChange: (filters: Filters) => void; className?: string }) {
  const settings = useSettings()
  const [picking, setPicking] = useState(false)
  const row = useRef<HTMLDivElement>(null)
  // What is on can be seen, as the screen opens and when a period is picked (its name takes more room than "Período").
  useLayoutEffect(() => {
    const box = row.current
    const on = [...(box?.querySelectorAll<HTMLElement>('[aria-pressed="true"]') ?? [])].at(-1)
    if (box && on && on.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = on.offsetLeft - 48
  }, [filters.period])

  const named = signifiersOf(settings)
  // One that isn't in Ajustes any more still shows while it is on, for it to be taken off.
  const signs = [...named, ...filters.signs.filter((sign) => !named.some(({ symbol }) => symbol === sign)).map((symbol) => ({ symbol, meaning: '' }))]
  const filter = (name: FilterName) => (
    <button key={name} type="button" aria-pressed={filters.on.includes(name)} onClick={() => onChange(toggleFilter(filters, name))} className={chip(filters.on.includes(name))}>
      {FILTER_LABEL[name]}
    </button>
  )
  return (
    <div ref={row} role="group" aria-label="Filtros" className={cx('relative flex gap-2 lg:flex-wrap lg:gap-1.5', className)}>
      {filter('abertas')}
      {filter('concluidas')}
      {signs.map(({ symbol, meaning }) => {
        const on = filters.signs.includes(symbol)
        return (
          <button key={symbol} type="button" aria-pressed={on} onClick={() => onChange(toggleSign(filters, symbol))} className={chip(on)}>
            <span className="font-semibold text-accent-ink">{symbol}</span>
            {meaning !== symbol && meaning}
          </button>
        )
      })}
      {filter('eventos')}
      {filter('notas')}
      {filter('reflexoes')}
      <button type="button" aria-pressed={!!filters.period} aria-haspopup="dialog" onClick={() => setPicking(true)} className={chip(!!filters.period)}>
        {filters.period ? periodLabel(filters.period, today) : 'Período'}
      </button>
      {picking && (
        <PeriodSheet
          period={filters.period}
          today={today}
          onClose={() => setPicking(false)}
          onPick={(period) => {
            setPicking(false)
            onChange({ on: filters.on, signs: filters.signs, ...(period && { period }) })
          }}
        />
      )}
    </div>
  )
}

const NAMED = Object.keys(PERIOD_LABEL) as NamedPeriod[]

/** Years of four digits: without a last day the browser takes six. */
const FIRST_DAY = '1900-01-01'
const LAST_DAY = '9999-12-31'

/** The stretch of time to look in: one with a name, or from a day to another. */
function PeriodSheet({ period, today, onPick, onClose }: { period?: Period; today: DayKey; onPick: (period: Period | undefined) => void; onClose: () => void }) {
  const chosen = typeof period === 'object' ? period : undefined
  const [from, setFrom] = useState(chosen?.from ?? '')
  const [to, setTo] = useState(chosen?.to ?? '')
  return (
    <Modal open title="Período" onClose={onClose}>
      <ul className="space-y-1.5">
        {NAMED.map((name) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={period === name}
              onClick={() => onPick(name)}
              className={cx(
                'flex min-h-11 w-full items-center justify-between gap-3 rounded-[10px] border px-3 text-left text-sm',
                period === name ? 'border-accent-ink bg-accent/15 text-ink' : 'border-line text-ink hover:bg-surface-2',
              )}
            >
              {PERIOD_LABEL[name]}
              <span className="text-xs text-muted tabular-nums">{periodLabel(periodDays(name, today), today)}</span>
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 grid grid-cols-2 gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (from && to) onPick({ from, to })
        }}
      >
        <Field label="De">
          <TextInput type="date" min={FIRST_DAY} max={LAST_DAY} value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="Até">
          <TextInput type="date" min={FIRST_DAY} max={LAST_DAY} value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <Button type="submit" variant="primary" disabled={!from || !to} className="col-span-2">
          Usar estas datas
        </Button>
        {period && (
          <Button variant="ghost" onClick={() => onPick(undefined)} className="col-span-2">
            Tirar o período
          </Button>
        )}
      </form>
    </Modal>
  )
}
