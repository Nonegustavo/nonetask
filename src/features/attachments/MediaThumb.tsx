import { AudioLines } from 'lucide-react'
import { cx } from '../../components/ui'
import type { Media } from '../../db/types'
import { DrawingSvg } from '../drawing/DrawingSvg'
import { useFileUrl } from './files'
import { Waiting } from './Viewer'

/** A photo, drawing or audio in a square of the attachments area. */
export function MediaThumb({ media, className }: { media: Media; className?: string }) {
  if (media.kind === 'drawing') return <DrawingSvg drawing={media.drawing ?? { strokes: [] }} className={cx('bg-paper', className)} />
  if (media.kind === 'audio')
    return (
      <span className={cx('flex flex-col items-center justify-center gap-1 bg-surface-2 text-ink-2', className)}>
        <AudioLines size={28} aria-hidden />
        {media.seconds !== undefined && (
          <span className="text-xs tabular-nums">
            {Math.floor(media.seconds / 60)}:{String(media.seconds % 60).padStart(2, '0')}
          </span>
        )}
      </span>
    )
  return <Photo media={media} className={className} />
}

function Photo({ media, className }: { media: Media; className?: string }) {
  const state = useFileUrl(media)
  if (!('url' in state)) return <Waiting state={state} className={className} />
  return <img src={state.url} alt="" draggable={false} className={cx('object-cover', className)} />
}
