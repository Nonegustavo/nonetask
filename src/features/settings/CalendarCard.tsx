import { useEffect, useState } from 'react'
import { Button, Card, Switch } from '../../components/ui'
import { configureCalendar, hasDeviceCalendar, phoneCalendars, useCalendarStore, type PhoneCalendar } from '../calendar/device'
import { askExact, useReminderStatus } from '../reminders/native'

/**
 * The phone's calendars (Google Agenda and the others on the phone), read only: their events on the
 * day's page and their reminders rung by the NoneTask. Only in the Android app with the plugin.
 */
export function CalendarCard() {
  if (!hasDeviceCalendar()) return null
  return <CalendarSettings />
}

function CalendarSettings() {
  const { config, version } = useCalendarStore()
  const reminders = useReminderStatus()
  const [calendars, setCalendars] = useState<PhoneCalendar[]>()
  const [problem, setProblem] = useState<string>()
  const on = config?.on === true && config.permission === 'granted'

  useEffect(() => {
    if (!on) return
    let current = true
    phoneCalendars()
      .then((list) => current && setCalendars(list))
      .catch((error: unknown) => console.warn('Agenda', error))
    return () => {
      current = false
    }
  }, [on, version])

  async function turn(next: boolean) {
    setProblem(undefined)
    try {
      await configureCalendar({ on: next })
    } catch {
      setProblem('Sem a permissão de ler a agenda, o NoneTask não vê os compromissos. Dá para permitir nas configurações do app no Android.')
    }
  }

  async function choose(id: string, included: boolean) {
    if (!calendars) return
    const ids = calendars.filter((calendar) => (calendar.id === id ? included : calendar.included)).map((calendar) => calendar.id)
    setCalendars(calendars.map((calendar) => (calendar.id === id ? { ...calendar, included } : calendar)))
    await configureCalendar({ calendars: ids }).catch(() => undefined)
  }

  return (
    <Card title="Google Agenda">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">Compromissos da agenda do celular</p>
            <p className="text-xs text-muted">
              Aparecem na página do dia e avisam no lembrete que cada um tem no Google Agenda, mesmo com o app fechado. O NoneTask só lê, não muda
              nada na agenda.
            </p>
          </div>
          <Switch label="Compromissos da agenda do celular" checked={on} onChange={(next) => void turn(next)} />
        </div>
        {problem && <p className="text-xs text-[var(--critical)]">{problem}</p>}
        {on && calendars && (
          <ul className="space-y-2">
            {calendars.map((calendar) => (
              <li key={calendar.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: calendar.color }} />
                  <span className="min-w-0">
                    <span className="block truncate text-ink">{calendar.name}</span>
                    {calendar.account && calendar.account !== calendar.name && <span className="block truncate text-xs text-muted">{calendar.account}</span>}
                  </span>
                </span>
                <Switch label={calendar.name} checked={calendar.included} onChange={(included) => void choose(calendar.id, included)} />
              </li>
            ))}
          </ul>
        )}
        {on && reminders.exact && reminders.exact !== 'granted' && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <p className="text-ink-2">Sem a permissão de alarmes, o Android pode atrasar um aviso alguns minutos.</p>
            <Button size="sm" onClick={() => void askExact()}>
              Permitir
            </Button>
          </div>
        )}
        {on && <p className="text-xs text-muted">Para não receber o aviso duas vezes, desligue as notificações do app Google Agenda no Android.</p>}
      </div>
    </Card>
  )
}
