import { Mic, Square, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/ui'
import type { Media } from '../../db/types'
import { addAudio } from './store'

/** The types to record in, the first the browser can write (the storage takes all of them). */
const RECORD_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']

/**
 * A new audio: recorded here (the computer's or the phone's microphone) or picked from the files. The
 * phone's app needs a new version to use the microphone; until then the file picker serves there.
 */
export function Recorder({ onDone, onClose }: { onDone: (media: Media) => void; onClose: () => void }) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [problem, setProblem] = useState<string>()
  const recorder = useRef<MediaRecorder>(undefined)
  const started = useRef(0)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!recording) return
    const tick = setInterval(() => setSeconds(Math.floor((Date.now() - started.current) / 1000)), 250)
    return () => clearInterval(tick)
  }, [recording])
  // Leaving while recording stops the microphone.
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((track) => track.stop()), [])

  const keep = async (blob: Blob, name?: string, length?: number) => {
    try {
      onDone(await addAudio(blob, name, length))
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Não deu para guardar o áudio.')
    }
  }

  const start = async () => {
    setProblem(undefined)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setProblem('Aqui não dá para gravar. Escolha um arquivo de áudio.')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setProblem('O microfone não foi liberado. No celular, gravar precisa do app novo; dá para escolher um arquivo de áudio.')
      return
    }
    const mimeType = RECORD_TYPES.find((type) => MediaRecorder.isTypeSupported(type))
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    const chunks: Blob[] = []
    rec.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data)
    rec.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      const length = (Date.now() - started.current) / 1000
      void keep(new Blob(chunks, { type: rec.mimeType || mimeType || 'audio/webm' }), undefined, length)
    }
    recorder.current = rec
    started.current = Date.now()
    setSeconds(0)
    rec.start()
    setRecording(true)
  }

  const stop = () => {
    recorder.current?.stop()
    setRecording(false)
  }

  return (
    <Modal open title="Novo áudio" onClose={() => (recording ? stop() : onClose())}>
      <div className="flex flex-col items-center gap-4 py-2">
        <p className="font-display text-4xl tabular-nums" aria-live="polite">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </p>
        {recording ? (
          <Button variant="danger" onClick={stop}>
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
