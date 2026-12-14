import { useLayoutEffect, useRef } from 'react'

/**
 * Keeps a row of the page a whole number of the grid's squares tall. Each line of text is one square
 * already; this is for what the font or the phone's text size does on top of that (a glyph from another
 * font, a bigger font setting), which would push every row under it off the dots. The row grows to the
 * next square; what it holds stays where it is.
 */
export function useGridSnap<T extends HTMLElement, C extends HTMLElement>() {
  const row = useRef<T>(null)
  const content = useRef<C>(null)
  useLayoutEffect(() => {
    const rowEl = row.current
    const contentEl = content.current
    if (!rowEl || !contentEl || typeof ResizeObserver === 'undefined') return
    const snap = () => {
      const g = parseFloat(getComputedStyle(rowEl).getPropertyValue('--g')) || 28
      const height = contentEl.getBoundingClientRect().height
      // A hair over a square (rounding) is still that square.
      const rows = Math.max(1, Math.ceil(height / g - 0.04))
      const next = `${rows * g}px`
      if (rowEl.style.minHeight !== next) rowEl.style.minHeight = next
    }
    snap()
    const observer = new ResizeObserver(snap)
    observer.observe(contentEl)
    return () => observer.disconnect()
  }, [])
  return { row, content }
}
