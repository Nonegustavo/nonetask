/**
 * The phone's vibrations in the app: on or off, and for each moment that vibrates, how strong (or not
 * at all). Pure, so the settings card, the haptics and the tests share it.
 */

/** The moments that vibrate under the finger. */
export type VibrationEvent = 'done' | 'add' | 'type' | 'swipe' | 'hold' | 'marks' | 'linked'

/**
 * From none to strong. The four `soft` ones, below light, are only a short pulse at the phone's own
 * strength (the shorter, the fainter); light, medium and strong are the plugin's impacts.
 */
export type VibrationLevel = 'off' | 'soft1' | 'soft2' | 'soft3' | 'soft4' | 'light' | 'medium' | 'strong'

/** How long each pulse below light lasts, in milliseconds: some phones don't move at all for the shortest. */
export const SOFT_PULSE_MS = { soft1: 2, soft2: 4, soft3: 7, soft4: 11 } as const satisfies Partial<Record<VibrationLevel, number>>

export const isSoft = (level: VibrationLevel): level is keyof typeof SOFT_PULSE_MS => level in SOFT_PULSE_MS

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

/** The levels from none to strong, in the order the settings' slider runs. */
export const VIBRATION_LEVELS: readonly { value: VibrationLevel; label: string }[] = [
  { value: 'off', label: 'Não' },
  { value: 'soft1', label: 'Sutil 1' },
  { value: 'soft2', label: 'Sutil 2' },
  { value: 'soft3', label: 'Sutil 3' },
  { value: 'soft4', label: 'Sutil 4' },
  { value: 'light', label: 'Leve' },
  { value: 'medium', label: 'Média' },
  { value: 'strong', label: 'Forte' },
]

/** A level's place on the slider (an unknown one, from a newer version, counts as light). */
export function levelIndex(level: VibrationLevel | undefined): number {
  const index = VIBRATION_LEVELS.findIndex((option) => option.value === level)
  return index < 0 ? VIBRATION_LEVELS.findIndex((option) => option.value === 'light') : index
}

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
