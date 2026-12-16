import { useId } from 'react'
import { cx } from '../../components/ui'
import type { Drawing } from '../../db/types'
import { PAGE, strokeColor, strokePath } from './drawing'

/** A drawing as it was saved, scaled to its box (a collection's cover, an attachment). */
export function DrawingSvg({ drawing, className, label = 'Desenho' }: { drawing: Drawing; className?: string; label?: string }) {
  const id = useId()
  return (
    <svg viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} className={cx('block', className)} role="img" aria-label={label}>
      {drawing.background === 'dots' && (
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
        <path key={index} d={strokePath(stroke.points)} fill="none" stroke={strokeColor(stroke.color)} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  )
}
