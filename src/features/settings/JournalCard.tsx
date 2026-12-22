import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, Field, IconButton, Select, TextInput } from '../../components/ui'
import { useSettings } from '../../db/hooks'
import { updateSettings } from '../../db/settings'
import type { Signifier } from '../../db/types'
import { BUILT_IN, isMarkSymbol, signifiersOf } from '../journal/marks'
import { QuestionsField } from './QuestionsField'

/** How the journal behaves: when a task carried along too often starts to stand out, the signifiers and the reflection's questions. */
export function JournalCard() {
  const { staleAfter, hideDone, zenLinked } = useSettings()
  return (
    <Card title="Diário">
      <div className="space-y-5">
        <Field label="Destacar tarefa adiada a partir de" hint="Uma tarefa levada para frente muitas vezes ganha uma marca, para você decidir se ainda vale a pena.">
          <Select value={staleAfter} onChange={(event) => void updateSettings(() => ({ staleAfter: Number(event.target.value) }))}>
            {[2, 3, 4, 5, 7, 10].map((n) => (
              <option key={n} value={n}>
                {n} vezes
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tarefas concluídas" hint="Ocultas, as tarefas e os eventos concluídos e as tarefas canceladas saem das páginas, junto com os hábitos pulados. O olho no alto da página do dia troca isso também.">
          <Select value={hideDone ? 'hide' : 'show'} onChange={(event) => void updateSettings(() => ({ hideDone: event.target.value === 'hide' }))}>
            <option value="show">Mostrar, com ×</option>
            <option value="hide">Ocultar</option>
          </Select>
        </Field>
        <Field label="Modo zen" hint="O modo zen mostra só a página do dia, sem o resto do app. Abre pela folha no alto da página do dia; para sair, toque no X, duas vezes fora da página ou Esc no computador.">
          <Select value={zenLinked ? 'linked' : 'tasks'} onChange={(event) => void updateSettings(() => ({ zenLinked: event.target.value === 'linked' }))}>
            <option value="tasks">Só os bullets do NoneTask</option>
            <option value="linked">Também os itens do Fit e do Cash</option>
          </Select>
        </Field>
        <Signifiers />
        <QuestionsField />
      </div>
    </Card>
  )
}

/** Stores the whole list, with * and ! always in it. */
const saveSignifiers = (change: (list: Signifier[]) => Signifier[]) =>
  updateSettings((settings) => ({ signifiers: change(signifiersOf(settings)) }))

/**
 * The signifiers written before a bullet (in the column before its sign): what each one means, which
 * can be renamed, and new ones, a symbol and its meaning. * and ! stay; the ones added can go.
 */
function Signifiers() {
  const settings = useSettings()
  const list = signifiersOf(settings)
  const [symbol, setSymbol] = useState('')
  const [meaning, setMeaning] = useState('')
  const typed = symbol.trim()
  const problem = !typed
    ? undefined
    : !isMarkSymbol(typed)
      ? 'Use um só símbolo, letra ou número.'
      : list.some((s) => s.symbol === typed)
        ? 'Esse símbolo já está na lista.'
        : undefined

  const add = () => {
    if (!typed || problem) return
    void saveSignifiers((now) => [...now, { symbol: typed, meaning: meaning.trim() || typed }])
    setSymbol('')
    setMeaning('')
  }

  return (
    <div>
      <p className="text-sm font-medium text-ink-2">Sinais</p>
      <p className="mt-1 text-xs text-muted">
        Ficam na coluna antes do bullet. Toque no espaço vazio antes de um bullet para pôr um sinal, ou escreva o símbolo no começo da
        linha (letras e números só pelo toque).
      </p>
      <ul className="mt-3 space-y-2">
        {list.map((item) => (
          <li key={item.symbol} className="flex items-center gap-2">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-lg font-semibold text-accent-ink">
              {item.symbol}
            </span>
            <div className="min-w-0 flex-1">
              <Meaning item={item} />
            </div>
            {BUILT_IN.some((b) => b.symbol === item.symbol) ? (
              <span className="size-10 shrink-0" />
            ) : (
              <IconButton
                label={`Tirar o sinal ${item.symbol}`}
                onClick={() => void saveSignifiers((now) => now.filter((s) => s.symbol !== item.symbol))}
              >
                <Trash2 size={18} />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <div className="w-14 shrink-0">
          <TextInput
            aria-label="Símbolo novo"
            placeholder="#"
            value={symbol}
            onChange={(event) => setSymbol(event.target.value)}
            className="text-center text-lg"
            maxLength={8}
          />
        </div>
        <div className="min-w-0 flex-1">
          <TextInput aria-label="O que o símbolo novo quer dizer" placeholder="Significado" value={meaning} onChange={(event) => setMeaning(event.target.value)} />
        </div>
        <Button type="submit" disabled={!typed || !!problem}>
          <Plus size={16} /> Pôr
        </Button>
      </form>
      {problem && <p className="mt-1 text-xs text-[var(--critical)]">{problem}</p>}
    </div>
  )
}

/** A signifier's meaning, saved when the field is left (not at each letter). */
function Meaning({ item }: { item: Signifier }) {
  const [text, setText] = useState(item.meaning)
  const [saved, setSaved] = useState(item.meaning)
  // A change that arrived from elsewhere (the other device) shows, unless it's being typed over.
  if (saved !== item.meaning) {
    setSaved(item.meaning)
    setText(item.meaning)
  }
  return (
    <TextInput
      aria-label={`O que ${item.symbol} quer dizer`}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        const next = text.trim()
        if (!next) return setText(item.meaning)
        if (next !== item.meaning) void saveSignifiers((now) => now.map((s) => (s.symbol === item.symbol ? { ...s, meaning: next } : s)))
      }}
    />
  )
}
