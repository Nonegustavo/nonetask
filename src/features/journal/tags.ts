import { fold } from '../../lib/fold'

/**
 * Tags, as signifiers written in the text: #livro, #casa, #ideia-boa. A tag starts after a space (or
 * the line's start), and has at least one letter, so "#1" or "a#b" aren't tags.
 */
const TAG = /(^|[\s([{"'“])#([\p{L}\p{N}_-]*\p{L}[\p{L}\p{N}_-]*)/gu

/** A piece of a text: plain, or a tag (its name, without the #). */
export interface TagPart {
  text: string
  tag?: string
}

/** The text cut at its tags. Joining every part's text gives the text back. */
export function tagParts(text: string): TagPart[] {
  const parts: TagPart[] = []
  let last = 0
  for (const match of text.matchAll(TAG)) {
    const start = (match.index ?? 0) + match[1].length
    if (start > last) parts.push({ text: text.slice(last, start) })
    parts.push({ text: `#${match[2]}`, tag: match[2] })
    last = start + match[2].length + 1
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

/** The tags of a text, in the way search compares them (lower case, no accents), each once. */
export const tagsOf = (text: string): string[] => [...new Set(tagParts(text).flatMap((part) => (part.tag ? [fold(part.tag)] : [])))]

export const hasTags = (text: string): boolean => tagParts(text).some((part) => part.tag)

/** Every tag of the bullets, the most used first, with how many bullets have it. */
export function tagCounts(texts: string[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const text of texts) for (const tag of tagsOf(text)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'pt-BR'))
}

/** Where a tag leads: the search, with the tag as the query. */
export const tagLink = (tag: string): string => `/busca?q=${encodeURIComponent(`#${tag}`)}`
