import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, Field, IconButton, Switch, TextInput } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import { formatDay, shiftDay } from '../../lib/dates'
import { CITIES, holidaySettings, holidaysBetween, type CityId, type HolidayKind, type HolidaySettings } from '../../lib/holidays'
import { useToday } from '../../lib/useToday'

const KIND: Record<HolidayKind, string> = {
  nacional: 'nacional',
  facultativo: 'ponto facultativo',
  estadual: 'estadual',
  municipal: 'municipal',
  seu: 'seu',
}

const change = (edit: (now: HolidaySettings) => Partial<HolidaySettings>) =>
  void updateSettings((settings) => {
    const now = holidaySettings(settings.holidays)
    return { holidays: { ...now, ...edit(now) } }
  })

/**
 * The days off the repetitions go by ("Dias úteis", and moving a day that falls on one): the national
 * ones always, Carnaval, the state's and the chosen cities' (with Corpus Christi), and one's own.
 */
export function HolidaysCard() {
  const settings = holidaySettings(useSettings().holidays)
  const today = useToday()
  const next = holidaysBetween(today, shiftDay(today, 365), settings)
  return (
    <Card title="Feriados">
      <div className="space-y-4">
        <p className="text-xs text-muted">
          Contam como dia não útil nas repetições. Os nacionais, inclusive a Sexta-feira Santa, entram sempre; as datas que
          mudam com a Páscoa são calculadas a cada ano.
        </p>
        <Toggle
          label="Carnaval"
          detail="Segunda e terça (ponto facultativo)"
          checked={settings.carnaval}
          onChange={(carnaval) => change(() => ({ carnaval }))}
        />
        <Toggle
          label="Rio Grande do Sul"
          detail="20 de setembro, Revolução Farroupilha"
          checked={settings.state}
          onChange={(state) => change(() => ({ state }))}
        />
        {CITIES.map((city) => (
          <Toggle
            key={city.id}
            label={city.name}
            detail={city.id === 'gravatai' ? 'Corpus Christi e 2 de agosto' : 'Corpus Christi e 2 de fevereiro'}
            checked={settings.cities.includes(city.id)}
            onChange={(on) =>
              change((now) => ({ cities: on ? [...new Set<CityId>([...now.cities, city.id])] : now.cities.filter((id) => id !== city.id) }))
            }
          />
        ))}
        <OwnHolidays settings={settings} />
        <details>
          <summary className="cursor-pointer text-sm font-medium text-ink-2">Próximos 12 meses ({next.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {next.map((holiday) => (
              <li key={holiday.date} className="flex justify-between gap-3">
                <span>
                  <span className="tabular-nums text-ink-2">{formatDay(holiday.date, 'dd/MM')}</span> {holiday.name}
                </span>
                <span className="text-xs text-muted">
                  {formatDay(holiday.date, 'EEE')} · {KIND[holiday.kind]}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </Card>
  )
}

function Toggle({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="text-xs text-muted">{detail}</p>
      </div>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  )
}

/** Days off of one's own: every year on a day, or once. */
function OwnHolidays({ settings }: { settings: HolidaySettings }) {
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  const [yearly, setYearly] = useState(true)
  const add = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const own = { date: yearly ? date.slice(5) : date, name: name.trim() || 'Feriado' }
    change((now) => ({ own: [...now.own.filter((h) => h.date !== own.date), own].sort((a, b) => a.date.localeCompare(b.date)) }))
    setDate('')
    setName('')
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink">Seus feriados</p>
      {settings.own.length > 0 && (
        <ul className="space-y-1 text-sm">
          {settings.own.map((own) => (
            <li key={own.date} className="flex items-center justify-between gap-2">
              <span>
                <span className="tabular-nums text-ink-2">
                  {own.date.length === 5 ? `${own.date.slice(3)}/${own.date.slice(0, 2)}` : formatDay(own.date, 'dd/MM/yyyy')}
                </span>{' '}
                {own.name}
                {own.date.length === 5 && <span className="text-xs text-muted"> · todo ano</span>}
              </span>
              <IconButton label={`Tirar ${own.name}`} onClick={() => change((now) => ({ own: now.own.filter((h) => h.date !== own.date) }))}>
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Dia">
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            aria-label="Dia do feriado"
            className="h-11 rounded-[10px] border border-line bg-plane px-2 text-base text-ink outline-none focus:border-accent-ink focus:ring-2 focus:ring-accent/30"
          />
        </Field>
        <div className="min-w-32 flex-1">
          <Field label="Nome">
            <TextInput value={name} onChange={(event) => setName(event.target.value)} placeholder="Aniversário da empresa" />
          </Field>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={yearly} onChange={(event) => setYearly(event.target.checked)} />
          Todo ano
        </label>
        <Button size="sm" disabled={!date} onClick={add}>
          <Plus size={16} /> Adicionar
        </Button>
      </div>
    </div>
  )
}
