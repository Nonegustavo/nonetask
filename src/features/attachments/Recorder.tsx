import { Mic, Square, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/ui'
import type { Media } from '../../db/types'
import { canRecord, startRecording, type RecordingSession } from './recorder'
import { addAudio } from './store'

/**
 * A new audio: recorded here (the computer's or the phone's microphone) or picked from the files. While
 * recording, what is said is written down (Android 13 or later in the app; Chrome or Edge on the computer)
 * and kept with the audio.
 */
export function Recorder({ onDone, onClose }: { onDone: (media: Media) => void; onClose: () => void }) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [live, setLive] = useState('')
  const [problem, setProblem] = useState<string>()
  const session = useRef<RecordingSession>(undefined)
  const started = useRef(0)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!recording) return
    const tick = setInterval(() => setSeconds(Math.floor((Date.now() - started.current) / 1000)), 250)
    return () => clearInterval(tick)
  }, [recording])
  // Leaving while recording lets the microphone go.
  useEffect(() => () => void session.current?.cancel().catch(() => undefined), [])

  const keep = async (blob: Blob, name?: string, length?: number, transcript?: string) => {
    try {
      onDone(await addAudio(blob, name, length, undefined, transcript))
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Não deu para guardar o áudio.')
    }
  }

  const start = async () => {
    setProblem(undefined)
    if (!canRecord()) {
      setProblem('Aqui não dá para gravar. Escolha um arquivo de áudio.')
      return
    }
    setLive('')
    try {
      session.current = await startRecording(setLive)
    } catch {
      setProblem('O microfone não foi liberado. No celular, gravar precisa do app novo; dá para escolher um arquivo de áudio.')
      return
    }
    started.current = Date.now()
    setSeconds(0)
    setRecording(true)
  }

  const stop = async () => {
    const now = session.current
    session.current = undefined
    setRecording(false)
    if (!now) return
    try {
      const done = await now.stop()
      await keep(done.blob, undefined, done.duration / 1000, done.transcript || live)
    } catch {
      setProblem('A gravação não terminou bem.')
    }
  }

  return (
    <Modal open title="Novo áudio" onClose={() => (recording ? void stop() : onClose())}>
      <div className="flex flex-col items-center gap-4 py-2">
        <p className="font-display text-4xl tabular-nums" aria-live="polite">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </p>
        {recording && <p className="min-h-10 text-center text-sm text-ink-2">{live || 'Gravando…'}</p>}
        {recording ? (
          <Button variant="danger" onClick={() => void stop()}>
            <Square size={16} /> Parar e guardar
          </Button>
        ) : (
          <Button variant="primary" onClick={() => void start()}>
            <Mic size={16} /> Gravar
          </Button>
        )}
        {!recording && (
          <Button variant="ghost" onClick={() => file.current?.click()}>
            <Upload size={16} /> Escolher arquivo de áudio
          </Button>
        )}
        <input
          ref={file}
          type="file"
          accept="audio/*"
          hidden
          onChange={(event) => {
            const picked = event.target.files?.[0]
            event.target.value = ''
            if (picked) void keep(picked, picked.name.replace(/\.[^.]+$/, ''))
          }}
        />
        {problem && <p className="text-center text-sm text-critical">{problem}</p>}
      </div>
    </Modal>
  )
}
