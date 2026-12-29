import { Shuffle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Card, cx } from '../../components/ui'
import { useReflection, useSettings } from '../../db/hooks'
import { foundClass, useFound } from './found'
import { questionFor, questionsOf } from './questions'
import { reflectionId, saveReflection } from './store'

/**
 * A few free lines about a day or a month, saved a moment after typing stops. A question sits above
 * them to help (Ajustes can turn it off); while nothing is written, another one can be asked for. The
 * question goes with the text, so it is read with the answer later.
 */
export function ReflectionCard({
  page,
  title,
  onPaper,
  found,
  foundStays,
}: {
  page: { date: string } | { month: string }
  title: string
  /** Written on the journal's page itself, line by line on the grid, instead of in a card of its own. */
  onPaper?: boolean
  /** The page was opened at it (from the search): in sight, and tinted for a moment. */
  found?: boolean
  /** It goes on marked, as the one chosen in the search beside the page. */
  foundStays?: boolean
}) {
  const id = reflectionId(page)
  const stored = useReflection(id)
  const settings = useSettings()
  const questions = questionsOf(settings)
  const [shift, setShift] = useState(0)
  const [text, setText] = useState<string>()
  const block = useRef<HTMLElement>(null)
  const tinted = useFound(found ? id : undefined, stored !== undefined, () => block.current)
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
  const list = 'date' in page ? questions.day : questions.month
  // What was answered keeps its question; an empty page shows the day's (or the one asked for).
  const question = value.trim() && stored?.question ? stored.question : questions.on ? questionFor(id, list, shift) : undefined
  const asked = useRef(question)
  asked.current = question

  function change(next: string) {
    setText(next)
    pending.current = next
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      pending.current = undefined
      void saveReflection(page, next, next.trim() ? asked.current : undefined)
    }, 600)
  }

  const prompt = question && (
    <div className="flex items-start gap-1">
      <p className={onPaper ? 'g-line min-w-0 flex-1 text-sm text-ink-2 italic' : 'min-w-0 flex-1 text-sm text-ink-2 italic'}>{question}</p>
      {!value.trim() && list.length > 1 && (
        <button
          type="button"
          aria-label="Outra pergunta"
          title="Outra pergunta"
          onClick={() => setShift((n) => n + 1)}
          className="g-cell shrink-0 rounded-md text-muted hover:bg-surface-2 hover:text-ink"
        >
          <Shuffle size={14} />
        </button>
      )}
    </div>
  )

  if (onPaper) {
    // As many lines as the text takes, and one more to go on writing; each one a row of the grid.
    const lines = Math.max(2, value.split('\n').length + 1)
    return (
      <section ref={block} className={cx(found && foundClass(tinted, foundStays))}>
        <h2 className="g-line font-display text-sm font-semibold tracking-[0.08em] text-ink-2 uppercase">{title}</h2>
        {prompt}
        <textarea
          value={value}
          onChange={(event) => change(event.target.value)}
          rows={lines}
          placeholder="Como foi? O que ficou, o que aprendeu."
          aria-label={title}
          data-swipe-through=""
          className="block min-h-[calc(var(--g)*2)] w-full resize-none bg-transparent p-0 text-base leading-[calc(var(--g)*var(--line-fix,1))] text-ink outline-none [field-sizing:content] placeholder:text-muted"
        />
      </section>
    )
  }

  return (
    <Card title={title}>
      {prompt && <div className="mb-2">{prompt}</div>}
      <textarea
        value={value}
        onChange={(event) => change(event.target.value)}
        rows={3}
        placeholder="Como foi? O que ficou, o que aprendeu."
        aria-label={title}
        className="w-full resize-y rounded-[10px] border border-line bg-plane px-3 py-2 text-base text-ink outline-none placeholder:text-muted focus:border-accent-ink focus:ring-2 focus:ring-accent/30"
      />
    </Card>
  )
}
