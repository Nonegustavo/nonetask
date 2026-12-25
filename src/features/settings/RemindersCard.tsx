import { useEffect } from 'react'
import { Button, Card, Field, Select, Switch } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { isAndroidApp } from '../../lib/platform'
import { askBattery, openAppSettings, useBatteryStatus, watchBattery } from '../reminders/battery'
import { askExact, askNotifications, reminderSetting, useReminderStatus } from '../reminders/native'

const BEFORE = [0, 5, 10, 15, 30, 60]

/** Reminders at a bullet's time: on or off, how long before, and what the phone allows. */
export function RemindersCard() {
  const settings = useSettings()
  const setting = reminderSetting(settings.reminders)
  const android = isAndroidApp()
  return (
    <Card title="Lembretes">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">Avisar no horário da anotação</p>
            <p className="text-xs text-muted">Tarefas e eventos abertos com hora, nos próximos 7 dias, inclusive os que se repetem.</p>
          </div>
          <Switch
            label="Avisar no horário da anotação"
            checked={setting.on}
            onChange={(on) => void updateSettings((now) => ({ reminders: { ...reminderSetting(now.reminders), on } }))}
          />
        </div>
        {setting.on && (
          <Field label="Quando">
            <Select
              value={setting.before}
              onChange={(event) => void updateSettings((now) => ({ reminders: { ...reminderSetting(now.reminders), before: Number(event.target.value) } }))}
            >
              {BEFORE.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'Na hora' : `${n} min antes`}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {setting.on && (android ? <PhoneStatus /> : <p className="text-xs text-muted">Os lembretes tocam no app do Android.</p>)}
      </div>
    </Card>
  )
}

function PhoneStatus() {
  const status = useReminderStatus()
  const battery = useBatteryStatus()
  useEffect(() => watchBattery(), [])
  return (
    <div className="space-y-2 text-sm">
      {status.display && status.display !== 'granted' ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink-2">O celular não está deixando o NoneTask mostrar notificações.</p>
          <Button size="sm" onClick={() => void askNotifications()}>
            Permitir
          </Button>
        </div>
      ) : status.exact && status.exact !== 'granted' ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink-2">Sem a permissão de alarmes, o Android pode atrasar um lembrete em até uma hora.</p>
          <Button size="sm" onClick={() => void askExact()}>
            Permitir
          </Button>
        </div>
      ) : (
        status.display === 'granted' && (
          <p className="text-ink-2">
            {status.set === 0 ? 'Nenhum lembrete marcado agora.' : `${status.set} ${status.set === 1 ? 'lembrete marcado' : 'lembretes marcados'} no celular.`}
          </p>
        )
      )}
      {/* The phone's battery saving holds an app's alarms, exact ones too: asked here, answered in Android's own question. */}
      {status.display === 'granted' && battery && !battery.unrestricted && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink-2">O celular segura os lembretes para economizar bateria, e eles podem chegar horas depois.</p>
          <Button size="sm" className="shrink-0" onClick={() => void askBattery()}>
            Liberar
          </Button>
        </div>
      )}
      {status.display === 'granted' && battery?.xiaomi && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted">No Xiaomi, nos ajustes do app, ligue o Início automático e deixe a Economia de bateria em Sem restrições.</p>
          <Button size="sm" variant="ghost" className="shrink-0" onClick={() => void openAppSettings()}>
            Abrir
          </Button>
        </div>
      )}
      {status.error && <p className="text-xs text-[var(--critical)]">Não consegui marcar os lembretes: {status.error}</p>}
    </div>
  )
}
