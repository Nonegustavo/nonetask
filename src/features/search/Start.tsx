import { History, X } from 'lucide-react'
import { useState } from 'react'
import { useGridSnap } from '../../components/gridSnap'
import { SkeletonLines } from '../../components/ui'
import { forgetSearch, recentSearches } from './recents'
import { tagsInUse, type SearchIndex, type TagCount } from './search'

/** How many tags show before "mais N". */
const TAGS = 24

/** Before anything is asked: the last searches that led somewhere, and the tags, to tap one instead of writing it. */
export function Start({ index, onSearch, onTag }: { index: SearchIndex | undefined; onSearch: (words: string) => void; onTag: (tag: string) => void }) {
  const [recents, setRecents] = useState(recentSearches)
  const tags = index && tagsInUse(index)
  if (!tags) return <SkeletonLines lines={3} />
  if (recents.length === 0 && tags.length === 0) return <p className="g-line text-sm text-ink-2">Procure por uma palavra, por uma data (15/12, março) ou por uma #tag.</p>
  return (
    <>
      {recents.length > 0 && (
        <section aria-label="Buscas recentes" className="mb-(--g)">
          <h2 className="g-line text-sm font-medium text-ink-2">Buscas recentes</h2>
          <ul>
            {recents.map((words) => (
              <li key={words} className="flex items-start rounded-md hover:bg-surface-2/70">
                <button type="button" onClick={() => onSearch(words)} className="flex min-w-0 flex-1 items-start rounded-md text-left">
                  <span className="g-cell flex items-center justify-center text-muted">
                    <History size={15} aria-hidden />
                  </span>
                  <span className="g-line min-w-0 flex-1 truncate">{words}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Tirar ${words} das buscas recentes`}
                  title="Tirar da lista"
                  onClick={() => setRecents(forgetSearch(words))}
                  className="g-cell flex items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-ink"
                >
                  <X size={15} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Tags tags={tags} onTag={onTag} />
    </>
  )
}

/** Tags in use, each with how many results it has. */
export function Tags({ tags, onTag }: { tags: readonly TagCount[]; onTag: (tag: string) => void }) {
  const [all, setAll] = useState(false)
  // Whatever rows they take, what comes under them stays on the dots.
  const { row, content } = useGridSnap<HTMLDivElement, HTMLDivElement>()
  const shown = all || tags.length <= TAGS + 1 ? tags : tags.slice(0, TAGS)
  if (tags.length === 0) return null
  return (
    <section aria-label="Tags">
      <h2 className="g-line text-sm font-medium text-ink-2">Tags</h2>
      <div ref={row}>
        <div ref={content} className="flex flex-wrap gap-2 py-1">
          {shown.map(({ tag, count }) => (
            <button key={tag} type="button" onClick={() => onTag(tag)} className="h-8 rounded-full bg-surface-2 px-3 text-sm text-accent-ink transition hover:bg-accent/15 active:scale-95">
              #{tag} <span className="text-xs text-muted tabular-nums">{count}</span>
            </button>
          ))}
          {shown.length < tags.length && (
            <button type="button" onClick={() => setAll(true)} className="h-8 px-2 text-sm font-medium text-accent-ink hover:underline">
              mais {tags.length - shown.length}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
