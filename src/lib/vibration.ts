/**
 * The phone's vibrations in the app: on or off, and for each moment that vibrates, how strong (or not
 * at all). Pure, so the settings card, the haptics and the tests share it.
 */

/** The moments that vibrate under the finger. */
export type VibrationEvent = 'done' | 'add' | 'type' | 'swipe' | 'hold' | 'marks' | 'linked'

export type VibrationLevel = 'off' | 'light' | 'medium' | 'strong'

export interface VibrationSetting {
  /** Off: nothing vibrates in the app (the reminders follow `reminders`). */
  on: boolean
  /** Each moment's strength; one left out is light, as the app always did. */
  events?: Partial<Record<VibrationEvent, VibrationLevel>>
  /** The reminders' notifications vibrate (true, the default) or only ring. */
  reminders?: boolean
}

/** The moments in the order the settings list them, with the words shown. */
export const VIBRATION_EVENTS: readonly { event: VibrationEvent; label: string; hint: string }[] = [
  { event: 'done', label: 'Concluir ou reabrir', hint: 'Tocar no sinal de uma tarefa ou evento, e o "Já fiz" da revisão.' },
  { event: 'add', label: 'Anotar uma linha', hint: 'Ao gravar o que escreveu na linha de escrever.' },
  { event: 'type', label: 'Trocar o tipo', hint: 'Tocar no sinal da linha de escrever (tarefa, evento, nota).' },
  { event: 'swipe', label: 'Deslizar a página', hint: 'Quando o dia (ou o mês) termina de passar ao deslizar para o lado.' },
  { event: 'hold', label: 'Segurar para arrastar', hint: 'Quando a linha solta do lugar para reordenar.' },
  { event: 'marks', label: 'Sinais', hint: 'Pôr ou tirar um sinal (*, ! e os seus).' },
  { event: 'linked', label: 'Hábitos e contas', hint: 'Marcar um hábito do NoneFit ou uma conta do NoneCash na página do dia.' },
]

export const VIBRATION_LEVELS: readonly { value: VibrationLevel; label: string }[] = [
  { value: 'off', label: 'Não' },
  { value: 'light', label: 'Leve' },
  { value: 'medium', label: 'Média' },
  { value: 'strong', label: 'Forte' },
]

/** The setting with its defaults: on, every moment light, reminders vibrating. */
export const vibrationSetting = (stored: VibrationSetting | undefined): Required<VibrationSetting> => ({
  on: stored?.on ?? true,
  events: { ...stored?.events },
  reminders: stored?.reminders ?? true,
})

/** How strongly a moment vibrates now: off when vibration is off. */
export function levelFor(stored: VibrationSetting | undefined, event: VibrationEvent): VibrationLevel {
  const setting = vibrationSetting(stored)
  if (!setting.on) return 'off'
  return setting.events[event] ?? 'light'
}

/** The level every moment shares, or undefined when they differ (for the "Todos" row). */
export function sharedLevel(stored: VibrationSetting | undefined): VibrationLevel | undefined {
  const levels = new Set(VIBRATION_EVENTS.map(({ event }) => vibrationSetting(stored).events[event] ?? 'light'))
  return levels.size === 1 ? [...levels][0] : undefined
}

/** One moment at a new level. */
export const withLevel = (stored: VibrationSetting | undefined, event: VibrationEvent, level: VibrationLevel): VibrationSetting => {
  const setting = vibrationSetting(stored)
  return { ...setting, events: { ...setting.events, [event]: level } }
}

/** Every moment at one level. */
export const withAllLevels = (stored: VibrationSetting | undefined, level: VibrationLevel): VibrationSetting => ({
  ...vibrationSetting(stored),
  events: Object.fromEntries(VIBRATION_EVENTS.map(({ event }) => [event, level])),
})
