import { cx } from '../../components/ui'
import { inlineParts } from './inline'

/**
 * A bullet's text with its formatting: bold, italic, underline. On the page the symbols hide; on the
 * line being written (`marks`) they stay, faint, so the text can still be edited.
 */
export function Formatted({ text, marks }: { text: string; marks?: boolean }) {
  const parts = inlineParts(text)
  if (parts.length <= 1 && !parts[0]?.mark && !parts[0]?.bold && !parts[0]?.italic && !parts[0]?.underline) return <>{text}</>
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
            className={cx(
              // While writing, the letters keep their width so the caret stays on them: bold is drawn
              // thicker and italic slanted, instead of switching to the bold or italic font.
              part.bold && (marks ? '[-webkit-text-stroke:0.04em_currentColor]' : 'font-bold'),
              part.italic && (marks ? 'inline-block [transform:skewX(-10deg)]' : 'italic'),
              part.underline && 'underline underline-offset-2',
            )}
          >
            {part.text}
          </span>
        ),
      )}
    </>
  )
}
