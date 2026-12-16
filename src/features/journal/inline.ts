/**
 * Simple formatting inside a bullet's text, as in Markdown: **negrito**, *itálico* or _itálico_, and
 * __sublinhado__. The text keeps the symbols; the page shows the formatting without them, and the line
 * being written shows both (the symbols faint).
 */
export interface InlinePart {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** One of the symbols themselves (**, *, _, __). */
  mark?: boolean
}

type Style = Pick<InlinePart, 'bold' | 'italic' | 'underline'>

const DELIMITERS = [
  { open: '**', style: { bold: true } },
  { open: '__', style: { underline: true } },
  { open: '*', style: { italic: true } },
  { open: '_', style: { italic: true } },
] as const

const isWord = (char: string | undefined) => !!char && /[\p{L}\p{N}]/u.test(char)

/** Where the span opened at `from` by `d` closes, or -1. Its inside starts and ends with something not blank. */
function closing(text: string, from: number, d: string): number {
  const start = from + d.length
  if (!text[start] || /\s/.test(text[start])) return -1
  // A lone * or _ right before another is part of a pair (**, __), not an italic of its own.
  if (d.length === 1 && text[start] === d) return -1
  // A lone _ inside a word (nome_do_arquivo) isn't formatting.
  if (d === '_' && isWord(text[from - 1])) return -1
  for (let i = start + 1; i <= text.length - d.length; i++) {
    if (text.startsWith(d, i) && !/\s/.test(text[i - 1])) {
      // * inside ** is not the end of an italic: "**a**" is bold, not two italics.
      if (d.length === 1 && text[i + 1] === d) {
        i++
        continue
      }
      if (d === '_' && isWord(text[i + 1])) continue
      // In a run of symbols ("***"), a pair closes at its end: "**a *b***" is bold around an italic.
      if (d.length === 2 && text[i + 2] === d[0]) continue
      return i
    }
  }
  return -1
}

/** The text cut into parts with their formatting. Joining every part's text gives the text back. */
export function inlineParts(text: string, style: Style = {}): InlinePart[] {
  const parts: InlinePart[] = []
  let plain = ''
  const flush = () => {
    if (plain) parts.push({ text: plain, ...style })
    plain = ''
  }
  let i = 0
  while (i < text.length) {
    const d = DELIMITERS.find(({ open }) => text.startsWith(open, i) && closing(text, i, open) > 0)
    if (!d) {
      plain += text[i]
      i++
      continue
    }
    const end = closing(text, i, d.open)
    flush()
    const inner = { ...style, ...d.style }
    parts.push({ text: d.open, ...style, mark: true })
    parts.push(...inlineParts(text.slice(i + d.open.length, end), inner))
    parts.push({ text: d.open, ...style, mark: true })
    i = end + d.open.length
  }
  flush()
  return parts
}

/** Whether the text has any formatting at all. */
export const hasInline = (text: string): boolean => inlineParts(text).some((part) => part.mark)

/** The text without the symbols of its formatting (for summaries, the widget, search). */
export const plainText = (text: string): string =>
  inlineParts(text)
    .filter((part) => !part.mark)
    .map((part) => part.text)
    .join('')
