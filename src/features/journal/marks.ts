import type { Entry, Settings, Signifier } from '../../db/types'

/** The two signifiers every journal has; what they mean can be renamed in Ajustes. */
export const BUILT_IN: readonly Signifier[] = [
  { symbol: '*', meaning: 'Prioridade' },
  { symbol: '!', meaning: 'Inspiração' },
]

/** Symbols that already say something on the page (the bullets and their states). */
const RESERVED = new Set(['.', '•', 'o', 'O', '○', '◦', '⊗', '-', '–', '—', 'x', 'X', '×', '>', '<'])

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }) : undefined

/** The first character as a person sees it (an emoji is one, though it takes two or more code units). */
export function firstGrapheme(text: string): string {
  if (!text) return ''
  if (segmenter) for (const { segment } of segmenter.segment(text)) return segment
  return String.fromCodePoint(text.codePointAt(0)!)
}

/**
 * Whether a symbol can be a signifier: one character, not a letter, digit or space (they'd clash with
 * the text of rapid logging), and not one of the bullets' own signs.
 */
export function isMarkSymbol(symbol: string): boolean {
  return symbol.length > 0 && firstGrapheme(symbol) === symbol && !/[\s\p{L}\p{N}]/u.test(symbol) && !RESERVED.has(symbol)
}

/** The journal's signifiers: * and ! first (with the meaning given to them), then the ones added, once each. */
export function signifiersOf(settings: Pick<Settings, 'signifiers'>): Signifier[] {
  const saved = settings.signifiers ?? []
  const meaningOf = (symbol: string) => saved.find((s) => s.symbol === symbol)?.meaning.trim()
  const list: Signifier[] = BUILT_IN.map((b) => ({ symbol: b.symbol, meaning: meaningOf(b.symbol) || b.meaning }))
  for (const s of saved) {
    if (!isMarkSymbol(s.symbol) || list.some((l) => l.symbol === s.symbol)) continue
    list.push({ symbol: s.symbol, meaning: s.meaning.trim() || s.symbol })
  }
  return list
}

/** The symbols added in Ajustes (not * nor !), which rapid logging also reads. */
export const extraSymbols = (signifiers: Signifier[]): string[] =>
  signifiers.map((s) => s.symbol).filter((symbol) => !BUILT_IN.some((b) => b.symbol === symbol))

/** The signifiers a bullet carries, in the order they're written before it. */
export function entryMarks(entry: Pick<Entry, 'priority' | 'inspiration' | 'marks'>): string[] {
  return [...(entry.priority ? ['*'] : []), ...(entry.inspiration ? ['!'] : []), ...(entry.marks ?? []).filter((m) => m !== '*' && m !== '!')]
}

/** The change that puts a signifier on a bullet, or takes it off. */
export function markChange(entry: Pick<Entry, 'marks'>, symbol: string, on: boolean): Pick<Entry, 'priority' | 'inspiration' | 'marks'> {
  if (symbol === '*') return { priority: on || undefined }
  if (symbol === '!') return { inspiration: on || undefined }
  const rest = (entry.marks ?? []).filter((m) => m !== symbol)
  const marks = on ? [...rest, symbol] : rest
  return { marks: marks.length ? marks : undefined }
}
