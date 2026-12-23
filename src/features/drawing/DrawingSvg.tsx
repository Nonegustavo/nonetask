import { useId } from 'react'
import { cx } from '../../components/ui'
import type { Drawing } from '../../db/types'
import { PAGE, strokeColor, shapePath } from './drawing'

/** A drawing as it was saved, scaled to its box (a collection's cover, an attachment). */
export function DrawingSvg({
  drawing,
  className,
  label = 'Desenho',
  thinnest = 0,
}: {
  drawing: Drawing
  className?: string
  label?: string
  /** The least a stroke measures, in the drawing's units: drawn small, a fine line would all but vanish. */
  thinnest?: number
}) {
  const id = useId()
  return (
    <svg viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} className={cx('block', className)} role="img" aria-label={label}>
      {drawing.background === 'dots' && thinnest === 0 && (
        <>
          <defs>
            <pattern id={`dots${id}`} width="40" height="40" patternUnits="userSpaceOnUse">
              <circle cx="20" cy="20" r="2" fill="var(--dot)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#dots${id})`} />
        </>
      )}
      {drawing.strokes.map((stroke, index) => (
        <path key={index} d={shapePath(stroke)} fill="none" stroke={strokeColor(stroke.color)} strokeWidth={Math.max(stroke.width, thinnest)} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  )
}
