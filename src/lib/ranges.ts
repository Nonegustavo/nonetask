/** A stretch of a text, from its first letter to the one after its last. */
export interface Range {
  from: number
  to: number
}

/**
 * A text cut at the ranges (in order, none over another): each piece, and whether it is in one. Joining the pieces
 * gives the text back. `start`: where the text begins in the whole the ranges are of, when it is only a part of it.
 */
export function cutAt(text: string, ranges: readonly Range[], start = 0): { text: string; found: boolean }[] {
  const pieces: { text: string; found: boolean }[] = []
  let last = 0
  for (const range of ranges) {
    const from = Math.max(range.from - start, last)
    const to = Math.min(range.to - start, text.length)
    if (to <= from) continue
    if (from > last) pieces.push({ text: text.slice(last, from), found: false })
    pieces.push({ text: text.slice(from, to), found: true })
    last = to
  }
  if (last < text.length) pieces.push({ text: text.slice(last), found: false })
  return pieces
}
