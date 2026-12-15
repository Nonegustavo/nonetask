import type { QuestionSetting, Settings } from '../../db/types'

/** The app's own questions for a day's reflection. */
export const DAY_QUESTIONS = [
  'O que deu certo hoje?',
  'Pelo que você é grato hoje?',
  'O que você aprendeu hoje?',
  'O que tomou mais energia hoje, e valeu a pena?',
  'O que você faria diferente amanhã?',
  'Qual foi o melhor momento do dia?',
  'O que ficou para trás, e por quê?',
  'Com quem foi bom falar hoje?',
  'O que você adiou e poderia fazer em 5 minutos?',
  'Do que você se orgulha hoje?',
  'O que te preocupou, e está nas suas mãos?',
  'Como você cuidou de você hoje?',
  'O que te fez rir hoje?',
  'Qual é a coisa mais importante para amanhã?',
]

/** The app's own questions for a month's reflection. */
export const MONTH_QUESTIONS = [
  'O que foi mais importante neste mês?',
  'Que tarefa você levou de um lado para outro e já pode largar?',
  'O que você quer manter no mês que vem?',
  'O que você quer mudar no mês que vem?',
  'Em que você gastou mais tempo, e era o que você queria?',
  'Qual foi a maior conquista do mês?',
  'O que você aprendeu neste mês?',
  'Que hábito ajudou, e qual atrapalhou?',
]

/** The setting with its defaults: on, the app's lists where none was written. */
export function questionsOf(settings: Pick<Settings, 'questions'>): Required<QuestionSetting> {
  const stored = settings.questions
  const clean = (list: string[] | undefined) => list?.map((q) => q.trim()).filter(Boolean) ?? []
  const day = clean(stored?.day)
  const month = clean(stored?.month)
  return { on: stored?.on ?? true, day: day.length ? day : DAY_QUESTIONS, month: month.length ? month : MONTH_QUESTIONS }
}

/** A number from a text, to pick the same question for the same day on every device. */
function hash(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** The question of a day or month (its reflection id), or the `shift`-th after it ("outra pergunta"). */
export const questionFor = (id: string, list: readonly string[], shift = 0): string | undefined =>
  list.length === 0 ? undefined : list[(hash(id) + shift) % list.length]
