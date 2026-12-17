import type { Entry, Reflection } from '../../db/types'
import { fold } from '../../lib/fold'
import { tagsOf } from '../journal/tags'

export { fold }

export type SearchFilter = 'all' | 'open'

export type SearchHit = { kind: 'entry'; entry: Entry; when: string } | { kind: 'reflection'; reflection: Reflection; when: string }

/** Where a hit leads: its day's page, its month's, the future log, or its collection. */
export function hitLink(hit: SearchHit, today: string): string {
  const item = hit.kind === 'entry' ? hit.entry : hit.reflection
  if (hit.kind === 'entry' && hit.entry.log === 'future') return '/futuro'
  if (hit.kind === 'entry' && hit.entry.log === 'collection') return `/colecoes/${hit.entry.collection ?? ''}`
  if (item.date) return item.date === today ? '/' : `/?dia=${item.date}`
  return `/futuro?mes=${item.month ?? ''}`
}

/**
 * The bullets and reflections that have every word of the query (in any order, accents and case
 * aside), the newest page first. A word with # in front ("#livro") is a tag: only the lines tagged
 * with it, not those where it is part of a word. "Abertas" keeps only the tasks still to do. At most `limit`.
 */
export function search(entries: Entry[], reflections: Reflection[], query: string, filter: SearchFilter, limit = 100): SearchHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const matches = (text: string) => {
    const folded = fold(text)
    const tags = words.some((word) => word.startsWith('#') && word.length > 1) ? tagsOf(text) : []
    return words.every((word) => (word.startsWith('#') && word.length > 1 ? tags.includes(word.slice(1)) : folded.includes(word)))
  }
  const hits: SearchHit[] = []
  for (const entry of entries) {
    if (entry.deleted) continue
    if (filter === 'open' && (entry.type !== 'task' || entry.status !== 'open')) continue
    if (matches(`${entry.text} ${entry.note?.title ?? ''}`)) hits.push({ kind: 'entry', entry, when: entry.date ?? entry.month ?? '' })
  }
  if (filter === 'all') {
    for (const reflection of reflections) {
      if (reflection.deleted || !reflection.text.trim()) continue
      if (matches(reflection.text)) hits.push({ kind: 'reflection', reflection, when: reflection.date ?? reflection.month ?? '' })
    }
  }
  // A month ("2026-12") sorts after its days, as the page that sums them up.
  const key = (hit: SearchHit) => (hit.when.length === 7 ? `${hit.when}-99` : hit.when)
  return hits.sort((a, b) => key(b).localeCompare(key(a)) || (a.kind === 'entry' && b.kind === 'entry' ? a.entry.order - b.entry.order : 0)).slice(0, limit)
}
