import { useEffect, useRef, useState } from 'react'
import { Card } from '../../components/ui'
import { useReflection } from '../../db/hooks'
import { reflectionId, saveReflection } from './store'

/** A few free lines about a day or a month, saved a moment after typing stops. */
export function ReflectionCard({ page, title }: { page: { date: string } | { month: string }; title: string }) {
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

  return (
    <Card title={title}>
      <textarea
        value={text ?? stored?.text ?? ''}
        onChange={(event) => {
          const value = event.target.value
          setText(value)
          pending.current = value
          clearTimeout(timer.current)
          timer.current = setTimeout(() => {
            pending.current = undefined
            void saveReflection(page, value)
          }, 600)
        }}
        rows={3}
        placeholder="Como foi? O que ficou, o que aprendeu."
        aria-label={title}
        className="w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink outline-none placeholder:text-muted focus:border-accent-ink focus:ring-2 focus:ring-accent/30"
      />
    </Card>
  )
}
