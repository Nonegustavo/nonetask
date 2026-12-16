import { useState } from 'react'
import { Switch } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { QuestionSetting } from '../../db/types'
import { DAY_QUESTIONS, MONTH_QUESTIONS, questionsOf } from '../journal/questions'

const saveQuestions = (change: (now: QuestionSetting) => QuestionSetting) =>
  updateSettings((settings) => ({ questions: change(settings.questions ?? { on: true }) }))

/** The questions above the reflections: on or off, and the lists (one per line; empty is the app's). */
export function QuestionsField() {
  const settings = useSettings()
  const { on } = questionsOf(settings)
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink-2">Perguntas na reflexão</p>
          <p className="mt-1 text-xs text-muted">Uma pergunta por dia e por mês, na página, no mês e na Revisão, para ajudar a escrever.</p>
        </div>
        <Switch label="Perguntas na reflexão" checked={on} onChange={(next) => void saveQuestions((now) => ({ ...now, on: next }))} />
      </div>
      {on && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-ink-2 select-none hover:text-ink">Mudar as perguntas</summary>
          <div className="mt-2 space-y-3">
            <QuestionList label="Do dia" stored={settings.questions?.day} defaults={DAY_QUESTIONS} field="day" />
            <QuestionList label="Do mês" stored={settings.questions?.month} defaults={MONTH_QUESTIONS} field="month" />
          </div>
        </details>
      )}
    </div>
  )
}

/** One list, edited as text, saved when the field is left. Emptied, it goes back to the app's. */
function QuestionList({ label, stored, defaults, field }: { label: string; stored?: string[]; defaults: string[]; field: 'day' | 'month' }) {
  const shown = (stored?.length ? stored : defaults).join('\n')
  const [text, setText] = useState(shown)
  const [saved, setSaved] = useState(shown)
  if (saved !== shown) {
    setSaved(shown)
    setText(shown)
  }
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-ink-2">{label} (uma por linha)</span>
      <textarea
        value={text}
        rows={6}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const lines = text.split('\n').map((q) => q.trim()).filter(Boolean)
          const same = lines.join('\n') === defaults.join('\n')
          void saveQuestions((now) => ({ ...now, [field]: same ? undefined : lines }))
        }}
        className="w-full resize-y rounded-[10px] border border-line bg-plane px-3 py-2 text-sm text-ink outline-none focus:border-accent-ink focus:ring-2 focus:ring-accent/30"
      />
    </label>
  )
}
