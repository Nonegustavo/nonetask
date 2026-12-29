import { fold, foldMap } from '../../lib/fold'
import type { Range } from '../../lib/ranges'
import { tagParts } from '../journal/tags'
import type { Word } from './query'

/** Where the words are in a text, in order: every time each one shows up, the ones that touch joined. */
export function markWords(text: string, words: readonly Word[]): Range[] {
  if (words.length === 0 || !text) return []
  const { folded, at } = foldMap(text)
  const ranges: Range[] = []
  for (const word of words) {
    if (word.tag) {
      let from = 0
      for (const part of tagParts(text)) {
        if (part.tag && fold(part.tag) === word.text) ranges.push({ from, to: from + part.text.length })
        from += part.text.length
      }
      continue
    }
    for (let i = folded.indexOf(word.text); i >= 0; i = folded.indexOf(word.text, i + word.text.length)) {
      const range = { from: at[i], to: at[i + word.text.length] }
      if (range.to > range.from) ranges.push(range)
    }
  }
  ranges.sort((a, b) => a.from - b.from || a.to - b.to)
  const joined: Range[] = []
  for (const range of ranges) {
    const last = joined.at(-1)
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to)
    else joined.push({ ...range })
  }
  return joined
}

/** How much of a long text shows before the word found, and in all. */
const BEFORE = 28
const SIZE = 90

/** The phrase around the first word found in a long text, on one line, with "…" where it was cut. */
export function phraseAround(text: string, words: readonly Word[], size = SIZE): { text: string; found: Range[] } {
  const line = text.replace(/\s+/g, ' ').trim()
  const first = markWords(line, words)[0]?.from ?? 0
  let from = 0
  if (first > BEFORE) {
    const space = line.indexOf(' ', first - BEFORE)
    from = space >= 0 && space < first ? space + 1 : first - BEFORE
  }
  let to = line.length
  if (to - from > size) {
    const space = line.lastIndexOf(' ', from + size)
    to = space > first ? space : from + size
  }
  const phrase = `${from > 0 ? '…' : ''}${line.slice(from, to)}${to < line.length ? '…' : ''}`
  return { text: phrase, found: markWords(phrase, words) }
}
