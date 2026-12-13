import { Card, Field, Select } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'

/** How the journal behaves: when a task carried along too often starts to stand out. */
export function JournalCard() {
  const { staleAfter } = useSettings()
  return (
    <Card title="Diário">
      <Field label="Destacar tarefa adiada a partir de" hint="Uma tarefa levada para frente muitas vezes ganha uma marca, para você decidir se ainda vale a pena.">
        <Select value={staleAfter} onChange={(event) => void updateSettings(() => ({ staleAfter: Number(event.target.value) }))}>
          {[2, 3, 4, 5, 7, 10].map((n) => (
            <option key={n} value={n}>
              {n} vezes
            </option>
          ))}
        </Select>
      </Field>
    </Card>
  )
}
