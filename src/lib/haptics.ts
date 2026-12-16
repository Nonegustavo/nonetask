import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { levelFor, type VibrationEvent, type VibrationLevel, type VibrationSetting } from './vibration'

const native = () => Capacitor.isNativePlatform()

const STYLE: Record<Exclude<VibrationLevel, 'off'>, ImpactStyle> = {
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
  void Haptics.impact({ style: STYLE[level] }).catch(() => undefined)
}

/** The tap for a moment in the app, as strong as Ajustes says (or none). */
export function feedback(event: VibrationEvent): void {
  vibrateAt(levelFor(current, event))
}
