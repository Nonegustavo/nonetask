import { Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../components/Modal'
import { Button, Switch } from '../../components/ui'
import type { Media } from '../../db/types'
import { dictatedLines } from './dictation'
import { startRecording, type Recording, type RecordingSession } from './recorder'
import { addAudio } from './store'

/**
 * Dictating bullets: what is said is written down as it's said; after stopping, the lines can be fixed
 * (one bullet per line) and the audio goes attached to the first, unless left out.
 */
export function Dictation({ onDone, onClose }: { onDone: (lines: string[], audio?: Media) => void; onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'recording' | 'done'>('idle')
  const [live, setLive] = useState('')
  const [text, setText] = useState('')
  const [keepAudio, setKeepAudio] = useState(true)
  const [seconds, setSeconds] = useState(0)
  const [problem, setProblem] = useState<string>()
  const [saving, setSaving] = useState(false)
  const session = useRef<RecordingSession>(undefined)
  const recording = useRef<Recording>(undefined)
  const started = useRef(0)

  useEffect(() => {
    if (state !== 'recording') return
    const tick = setInterval(() => setSeconds(Math.floor((Date.now() - started.current) / 1000)), 250)
    return () => clearInterval(tick)
  }, [state])
  // Leaving while recording lets the microphone go.
  useEffect(() => () => void session.current?.cancel().catch(() => undefined), [])

  const start = async () => {
    setProblem(undefined)
    setLive('')
    try {
      session.current = await startRecording(setLive)
    } catch {
      setProblem('Não deu para usar o microfone. No celular, ditar precisa do app novo e da permissão do microfone.')
      return
    }
    started.current = Date.now()
    setSeconds(0)
    setState('recording')
  }

  const stop = async () => {
    const now = session.current
    session.current = undefined
    if (!now) return
    try {
      const done = await now.stop()
      recording.current = done
      const said = done.transcript || live
      setText(dictatedLines(said).join('\n'))
      if (!said) setProblem('Nada foi escrito. Dá para digitar as linhas abaixo ou guardar só o áudio.')
    } catch {
      setProblem('A gravação não terminou bem.')
    }
    setState('done')
  }

  const lines = dictatedLines(text)
  const create = async () => {
    const done = recording.current
    setSaving(true)
    try {
      const audio = keepAudio && done ? await addAudio(done.blob, undefined, done.duration / 1000, undefined, done.transcript || live) : undefined
      onDone(lines, audio)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Não deu para guardar o áudio.')
      setSaving(false)
    }
  }
  const count = lines.length || (keepAudio && recording.current ? 1 : 0)

  return (
    <Modal open title="Ditar" onClose={() => (state === 'recording' ? void stop() : onClose())}>
      <div className="flex flex-col gap-4 py-2">
        {state !== 'done' && (
          <>
            <p className="text-center font-display text-4xl tabular-nums" aria-live="polite">
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </p>
            {state === 'recording' && <p className="min-h-12 text-center text-sm text-ink-2">{live || 'Pode falar…'}</p>}
            <div className="flex justify-center">
              {state === 'recording' ? (
                <Button variant="danger" onClick={() => void stop()}>
                  <Square size={16} /> Parar
                </Button>
              ) : (
                <Button variant="primary" onClick={() => void start()}>
                  <Mic size={16} /> Começar a falar
                </Button>
              )}
            </div>
          </>
        )}
        {state === 'done' && (
          <>
            <label className="text-sm text-ink-2" htmlFor="dictated">
              Uma anotação por linha
            </label>
            <textarea
              id="dictated"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={Math.min(Math.max(lines.length, 3), 10)}
              className="block w-full resize-y rounded-[10px] border border-line bg-surface p-3 text-base text-ink outline-none focus:border-accent"
            />
            {recording.current && <Switch checked={keepAudio} onChange={setKeepAudio} label="Anexar o áudio à primeira" />}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>
                Descartar
              </Button>
              <Button variant="primary" disabled={saving || count === 0} onClick={() => void create()}>
                {count === 1 ? 'Anotar 1 linha' : `Anotar ${count} linhas`}
              </Button>
            </div>
          </>
        )}
        {problem && <p className="text-center text-sm text-critical">{problem}</p>}
      </div>
    </Modal>
  )
}
