import { cx } from '../../components/ui'
import type { Collection } from '../../db/types'
import { DrawingSvg } from '../drawing/DrawingSvg'
import { PAGE } from '../drawing/drawing'

/** A collection's cover, small, at the left of its name: its drawing, or the first letter of the name while there is none. */
export function Cover({ collection, size = 44, className }: { collection: Pick<Collection, 'title' | 'cover'>; size?: number; className?: string }) {
  const { title, cover } = collection
  return (
    <span aria-hidden className={cx('flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-paper', className)} style={{ width: size, height: size }}>
      {cover && cover.strokes.length > 0 ? (
        // No stroke thinner than 1.5 px on the screen.
        <DrawingSvg drawing={cover} thinnest={(PAGE.width * 1.5) / size} className="size-full" label="" />
      ) : (
        <span className="font-display text-lg font-bold text-muted uppercase">{title.trim().charAt(0)}</span>
      )}
    </span>
  )
}
