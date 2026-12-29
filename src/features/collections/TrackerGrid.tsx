import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Confirm, Modal } from '../../components/Modal'
import { Button, IconButton, TextInput, cx } from '../../components/ui'
import type { Collection, Habit } from '../../db/types'
import { formatDay } from '../../lib/dates'
import { feedback } from '../../lib/haptics'
import { dayOfMonth, daysInMonth, monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { useToday } from '../../lib/useToday'
import { toggleHabitDay, updateCollection } from './store'
import { addHabit, monthCount, moveHabit, removeHabit, renameHabit, ticked } from './tracker'

/**
 * A tracker, as the Bullet Journal draws one: the month's days down the page, a column for each
 * habit, and a dot filled on each day it was done. A tap on a square marks it or takes the mark off;
 * a tap on a habit's name renames it, moves it or takes it away.
 */
export function TrackerGrid({ collection }: { collection: Collection }) {
  const today = useToday()
  const [month, setMonth] = useState(monthOf(today))
  const [naming, setNaming] = useState<{ habit?: Habit; name: string }>()
  const [removing, setRemoving] = useState<Habit>()
  const habits = collection.habits ?? []
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => dayOfMonth(month, i + 1))

  const save = () => {
    if (!naming?.name.trim()) return
    void updateCollection(collection.id, {
      habits: naming.habit ? renameHabit(habits, naming.habit.id, naming.name) : addHabit(habits, naming.name),
    })
    setNaming(undefined)
  }

  return (
    <section aria-label="Rastreador" className="mb-(--g)">
      {/* The computer's sheet is as wide as the window: the month's arrows stay by the grid, not at the sheet's edges. */}
      <div className="g-line flex items-center gap-1 lg:max-w-[calc(var(--g)*24)]">
        <IconButton label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft size={18} />
        </IconButton>
        <h2 className="min-w-0 flex-1 text-center font-display font-semibold first-letter:uppercase">{monthLabel(month)}</h2>
        <IconButton label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight size={18} />
        </IconButton>
        {/* On a phone the "+" alone: with its name the month wouldn't fit in one line. */}
        <Button size="sm" variant="secondary" className="max-sm:w-9 max-sm:px-0" aria-label="Novo hábito" title="Novo hábito" onClick={() => setNaming({ name: '' })}>
          <Plus size={16} /> <span className="max-sm:hidden">Hábito</span>
        </Button>
      </div>

      {habits.length === 0 ? (
        <p className="g-line pl-(--g) text-sm text-ink-2">Ponha os hábitos que quer acompanhar, como ler, treinar ou beber água.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-paper" aria-label="Dia" />
                {habits.map((habit) => (
                  <th key={habit.id} scope="col" className="px-0.5 pb-1 align-bottom font-normal">
                    <button
                      type="button"
                      onClick={() => setNaming({ habit, name: habit.name })}
                      title={habit.name}
                      className="block w-16 truncate rounded-md px-1 py-0.5 text-xs text-ink-2 hover:bg-surface-2 hover:text-ink"
                    >
                      {habit.name}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day} className={cx(day === today && 'text-accent-ink')}>
                  <th scope="row" className="sticky left-0 z-10 bg-paper pr-2 text-right font-normal whitespace-nowrap tabular-nums">
                    <span className="inline-block w-[2ch]">{Number(day.slice(8))}</span>{' '}
                    <span className={cx('text-xs', day === today ? 'text-accent-ink' : 'text-muted')}>{formatDay(day, 'EEE').slice(0, 3)}</span>
                  </th>
                  {habits.map((habit) => {
                    const on = ticked(collection.ticks, habit.id, day)
                    return (
                      <td key={habit.id} className="p-0 text-center">
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${habit.name}, ${formatDay(day, "d 'de' MMMM")}`}
                          onClick={() => {
                            feedback('type')
                            void toggleHabitDay(collection.id, habit.id, day)
                          }}
                          className="flex h-7 w-16 items-center justify-center rounded-md hover:bg-surface-2"
                        >
                          <span className={cx('rounded-full transition', on ? 'size-3.5 bg-accent-ink' : 'size-1.5 bg-muted/60')} />
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="sticky left-0 z-10 bg-paper pt-1 pr-2 text-right text-xs font-normal text-muted">
                  Total
                </th>
                {habits.map((habit) => (
                  <td key={habit.id} className="pt-1 text-center text-xs text-ink-2 tabular-nums">
                    {monthCount(collection.ticks, habit.id, month)}/{days.length}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <Modal open={naming !== undefined} title={naming?.habit ? 'Hábito' : 'Novo hábito'} onClose={() => setNaming(undefined)}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
          className="space-y-3"
        >
          <TextInput value={naming?.name ?? ''} onChange={(event) => setNaming((now) => now && { ...now, name: event.target.value })} aria-label="Nome do hábito" autoFocus />
          {naming?.habit && (
            <div className="flex gap-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => naming.habit && void updateCollection(collection.id, { habits: moveHabit(habits, naming.habit.id, -1) })}>
                <ChevronLeft size={16} /> Antes
              </Button>
              <Button type="button" variant="secondary" className="flex-1" onClick={() => naming.habit && void updateCollection(collection.id, { habits: moveHabit(habits, naming.habit.id, 1) })}>
                Depois <ChevronRight size={16} />
              </Button>
            </div>
          )}
          <Button type="submit" variant="primary" className="w-full" disabled={!naming?.name.trim()}>
            {naming?.habit ? 'Salvar' : 'Pôr no rastreador'}
          </Button>
          {naming?.habit && (
            <Button
              type="button"
              variant="danger"
              className="w-full"
              onClick={() => {
                setRemoving(naming.habit)
                setNaming(undefined)
              }}
            >
              Tirar o hábito
            </Button>
          )}
        </form>
      </Modal>

      {removing && (
        <Confirm
          title="Tirar o hábito?"
          message={`"${removing.name}" sai do rastreador, com todas as marcas dele.`}
          confirmLabel="Tirar"
          danger
          onConfirm={() => void updateCollection(collection.id, removeHabit(collection, removing.id))}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </section>
  )
}
