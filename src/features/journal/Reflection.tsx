import { useEffect, useRef, useState } from 'react'
import { Card } from '../../components/ui'
import { useReflection } from '../../db/hooks'
import { reflectionId, saveReflection } from './store'

/** A few free lines about a day or a month, saved a moment after typing stops. */
export function ReflectionCard({
  page,
  title,
  onPaper,
}: {
  page: { date: string } | { month: string }
  title: string
  /** Written on the journal's page itself, line by line on the grid, instead of in a card of its own. */
  onPaper?: boolean
}) {
  const id = reflectionId(page)
  const stored = useReflection(id)
  const [text, setText] = useState<string>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pending = useRef<string>(undefined)

  // Another page (or the sync) changed it: show what is stored, unless this field is being typed in.
  useEffect(() => {
    if (pending.current === undefined) setText(undefined)
  }, [stored?.text, id])

  // A pending save still goes through when the page changes or closes.
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      if (pending.current !== undefined) void saveReflection(page, pending.current)
      pending.current = undefined
    },
    // Saving belongs to the page it was typed on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id],
  )

  const value = text ?? stored?.text ?? ''
  function change(next: string) {
    setText(next)
    pending.current = next
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      pending.current = undefined
      void saveReflection(page, next)
    }, 600)
  }

  if (onPaper) {
    // As many lines as the text takes, and one more to go on writing; each one a row of the grid.
    const lines = Math.max(2, value.split('\n').length + 1)
    return (
      <section>
        <h2 className="g-line text-sm font-semibold text-ink-2">{title}</h2>
        <textarea
          value={value}
          onChange={(event) => change(event.target.value)}
          rows={lines}
          placeholder="Como foi? O que ficou, o que aprendeu."
          aria-label={title}
          data-swipe-through=""
          className="block min-h-[calc(var(--g)*2)] w-full resize-none bg-transparent p-0 text-base leading-(--g) text-ink outline-none [field-sizing:content] placeholder:text-muted"
        />
      </section>
    )
  }

  return (
    <Card title={title}>
      <textarea
        value={value}
        onChange={(event) => change(event.target.value)}
        rows={3}
        placeholder="Como foi? O que ficou, o que aprendeu."
        aria-label={title}
        className="w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink outline-none placeholder:text-muted focus:border-accent-ink focus:ring-2 focus:ring-accent/30"
      />
    </Card>
  )
}
