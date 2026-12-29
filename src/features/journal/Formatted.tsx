import { cx } from '../../components/ui'
import { cutAt, type Range } from '../../lib/ranges'
import { inlineParts, type InlinePart } from './inline'
import { tagParts, type TagPart } from './tags'

/**
 * A bullet's text with its formatting: bold, italic, underline, and its #tags. On the page the symbols
 * hide and a tag can be tapped (it opens the search with it: the line's tap looks for `data-tag`); on
 * the line being written (`marks`) the symbols stay, faint, so the text can still be edited. `found`: the
 * stretches of the text, as it reads without the symbols, to be tinted (the words the search found).
 */
export function Formatted({ text, marks, found }: { text: string; marks?: boolean; found?: readonly Range[] }) {
  const parts: (InlinePart & TagPart)[] = inlineParts(text).flatMap((part) => (part.mark ? [part] : tagParts(part.text).map((piece) => ({ ...part, ...piece }))))
  if (parts.length === 1 && !parts[0].mark && !parts[0].tag && !parts[0].bold && !parts[0].italic && !parts[0].underline) return <Tinted text={text} found={found} />
  // Where each part starts in the text without the symbols.
  const starts: number[] = []
  let length = 0
  for (const part of parts) {
    starts.push(length)
    if (!part.mark) length += part.text.length
  }
  return (
    <>
      {parts.map((part, index) =>
        part.mark ? (
          marks ? (
            <span key={index} className="text-muted">
              {part.text}
            </span>
          ) : null
        ) : (
          <span
            key={index}
            data-tag={!marks && part.tag ? part.tag : undefined}
            className={cx(
              // While writing, the letters keep their width so the caret stays on them: bold is drawn
              // thicker and italic slanted, instead of switching to the bold or italic font.
              part.bold && (marks ? '[-webkit-text-stroke:0.04em_currentColor]' : 'font-bold'),
              part.italic && (marks ? 'inline-block [transform:skewX(-10deg)]' : 'italic'),
              part.underline && 'underline underline-offset-2',
              part.tag && 'text-accent-ink',
              part.tag && !marks && 'cursor-pointer hover:underline',
            )}
          >
            <Tinted text={part.text} found={found} start={starts[index]} />
          </span>
        ),
      )}
    </>
  )
}

/** A text (or the part of one that starts at `start`) with the stretches found in it on a light tint. */
export function Tinted({ text, found, start }: { text: string; found?: readonly Range[]; start?: number }) {
  if (!found?.length) return <>{text}</>
  return (
    <>
      {cutAt(text, found, start).map((piece, index) =>
        piece.found ? (
          <mark key={index} className="rounded-[3px] bg-accent/30 text-inherit">
            {piece.text}
          </mark>
        ) : (
          piece.text
        ),
      )}
    </>
  )
}
