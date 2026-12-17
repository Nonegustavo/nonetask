import { CloudOff, ImageOff, LoaderCircle, X } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../components/ui'
import type { Media } from '../../db/types'
import { DrawingSvg } from '../drawing/DrawingSvg'
import { useFileUrl, type FileState } from './files'
import { mediaName } from './store'

/** How long the viewer takes to open and to close. */
const MS = 220

/**
 * A photo, drawing or audio over the whole screen. It grows in from the middle as it opens and shrinks
 * back as it closes (a tap outside it, the X, Escape or the phone's back).
 */
export function Viewer({ media, onClose }: { media: Media; onClose: () => void }) {
  const [shown, setShown] = useState(false)
  const closing = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const close = () => {
    if (closing.current) return
    closing.current = true
    setShown(false)
    setTimeout(onClose, MS)
  }
  const onEscape = useEffectEvent(() => close())
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true))
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    root.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [])

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={mediaName(media)}
      tabIndex={-1}
      onClick={(event) => event.target === event.currentTarget && close()}
      className={cx(
        'fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 outline-none transition-opacity motion-reduce:transition-none',
        shown ? 'opacity-100' : 'opacity-0',
      )}
      style={{ transitionDuration: `${MS}ms` }}
    >
      <button
        type="button"
        aria-label="Fechar"
        onClick={() => close()}
        className="absolute top-[max(env(safe-area-inset-top),0.75rem)] right-3 flex size-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <X size={22} />
      </button>
      <div
        className={cx('flex max-h-full max-w-full flex-col items-center gap-3 transition-transform ease-out motion-reduce:transition-none', shown ? 'scale-100' : 'scale-90')}
        style={{ transitionDuration: `${MS}ms` }}
      >
        {media.kind === 'drawing' ? (
          <DrawingSvg drawing={media.drawing ?? { strokes: [] }} className="aspect-square max-h-[80dvh] w-[min(90vw,80dvh)] rounded-xl bg-paper" />
        ) : (
          <FileView media={media} />
        )}
        {media.name && <p className="max-w-[90vw] truncate text-sm text-white/80">{media.name}</p>}
      </div>
    </div>,
    document.body,
  )
}

function FileView({ media }: { media: Media }) {
  const state = useFileUrl(media)
  if (!('url' in state)) return <Waiting state={state} className="size-48 rounded-xl" />
  return media.kind === 'audio' ? (
    <div className="w-[min(90vw,28rem)] rounded-xl bg-surface p-4">
      {/* The audio starts at once: opening it was asking to hear it. */}
      <audio src={state.url} controls autoPlay className="w-full" />
      {media.transcript && <p className="mt-3 max-h-[40dvh] overflow-y-auto text-sm whitespace-pre-wrap text-ink-2">{media.transcript}</p>}
    </div>
  ) : (
    <img src={state.url} alt={mediaName(media)} draggable={false} className="max-h-[80dvh] max-w-[90vw] rounded-lg object-contain" />
  )
}

/** What stands in for a file while it comes. */
export function Waiting({ state, className }: { state: Exclude<FileState, { url: string }>; className?: string }) {
  const [Icon, text] =
    state.waiting === 'download' ? [LoaderCircle, 'Baixando'] : state.waiting === 'failed' ? [ImageOff, 'Não baixou'] : [CloudOff, 'No outro aparelho']
  return (
    <span className={cx('flex flex-col items-center justify-center gap-1 bg-surface-2 text-center text-[11px] text-muted', className)}>
      <Icon size={18} className={state.waiting === 'download' ? 'animate-spin' : undefined} />
      {text}
    </span>
  )
}
