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

/**
 * Where a tag leads: the search, with the tag as the query (the space after it says it is written whole). As the
 * search itself writes its address (`searchAddress`), for it to know its list coming back.
 */
export const tagLink = (tag: string): string => `/busca?${new URLSearchParams({ q: `#${tag} ` })}`
