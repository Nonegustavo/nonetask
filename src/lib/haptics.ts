import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { isSoft, levelFor, SOFT_PULSE_MS, type VibrationEvent, type VibrationLevel, type VibrationSetting } from './vibration'

const native = () => Capacitor.isNativePlatform()

const STYLE: Record<'light' | 'medium' | 'strong', ImpactStyle> = {
  light: ImpactStyle.Light,
  medium: ImpactStyle.Medium,
  strong: ImpactStyle.Heavy,
}

/** The vibration setting now (Ajustes), kept current by `startVibration`. */
let current: VibrationSetting | undefined

export function setVibrationSetting(setting: VibrationSetting | undefined): void {
  current = setting
}

/** A tap of the given strength under the finger (Android app only). */
export function vibrateAt(level: VibrationLevel): void {
  if (level === 'off' || !native()) return
  // Below light: a pulse of a few milliseconds at the phone's own strength (the plugin can't lower the strength).
  if (isSoft(level)) void Haptics.vibrate({ duration: SOFT_PULSE_MS[level] }).catch(() => undefined)
  else if (level in STYLE) void Haptics.impact({ style: STYLE[level as keyof typeof STYLE] }).catch(() => undefined)
}

/** The tap for a moment in the app, as strong as Ajustes says (or none). */
export function feedback(event: VibrationEvent): void {
  vibrateAt(levelFor(current, event))
}
