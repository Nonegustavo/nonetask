import { Card, Field, Segmented, Switch } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { vibrateAt } from '../../lib/haptics'
import { isAndroidApp } from '../../lib/platform'
import {
  levelFor,
  sharedLevel,
  VIBRATION_EVENTS,
  VIBRATION_LEVELS,
  vibrationSetting,
  withAllLevels,
  withLevel,
  type VibrationLevel,
} from '../../lib/vibration'

/** The "Todos" row when the moments differ: no option lit. */
const MIXED = 'mixed' as VibrationLevel

/**
 * The phone's vibrations: on or off, the strength of each moment that vibrates (or none), one row to
 * set them all at once, and whether the reminders vibrate. Choosing a strength gives a taste of it.
 */
export function VibrationCard() {
  const settings = useSettings()
  const setting = vibrationSetting(settings.vibration)
  const android = isAndroidApp()
  const all = sharedLevel(settings.vibration)

  const pick = (level: VibrationLevel, change: (now: typeof settings.vibration) => typeof settings.vibration) => {
    vibrateAt(level)
    void updateSettings((now) => ({ vibration: change(now.vibration) }))
  }

  return (
    <Card title="Vibração">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">Vibrar ao tocar</p>
            <p className="text-xs text-muted">
              {android ? 'Um toque leve sob o dedo quando algo acontece no app.' : 'A vibração acontece no app do Android.'}
            </p>
          </div>
          <Switch
            label="Vibrar ao tocar"
            checked={setting.on}
            onChange={(on) => void updateSettings((now) => ({ vibration: { ...vibrationSetting(now.vibration), on } }))}
          />
        </div>
        {setting.on && (
          <>
            <Field label="Todos" hint="Muda a intensidade de todos os momentos de uma vez." group>
              <Segmented
                label="Intensidade de todos"
                value={all ?? MIXED}
                options={[...VIBRATION_LEVELS]}
                onChange={(level) => pick(level, (now) => withAllLevels(now, level))}
              />
            </Field>
            {VIBRATION_EVENTS.map(({ event, label, hint }) => (
              <Field key={event} label={label} hint={hint} group>
                <Segmented
                  label={label}
                  value={levelFor(settings.vibration, event)}
                  options={[...VIBRATION_LEVELS]}
                  onChange={(level) => pick(level, (now) => withLevel(now, event, level))}
                />
              </Field>
            ))}
          </>
        )}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">Vibrar nos lembretes</p>
            <p className="text-xs text-muted">
              Desligado, o lembrete só toca. A força da vibração dele é a do celular (Configurações do Android, notificações do NoneTask).
            </p>
          </div>
          <Switch
            label="Vibrar nos lembretes"
            checked={setting.reminders}
            onChange={(reminders) => void updateSettings((now) => ({ vibration: { ...vibrationSetting(now.vibration), reminders } }))}
          />
        </div>
      </div>
    </Card>
  )
}
