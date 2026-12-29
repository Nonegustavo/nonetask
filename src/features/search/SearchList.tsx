import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Button, SkeletonLines } from '../../components/ui'
import type { Entry, Media } from '../../db/types'
import { feedback } from '../../lib/haptics'
import { Viewer } from '../attachments/Viewer'
import { pageAddress, withSearch } from '../journal/address'
import { SignActions } from '../journal/SignActions'
import { ensureRepeats } from '../journal/store'
import { hasFilters, NO_FILTERS } from './filters'
import { withTag } from './query'
import { asFound, rememberSearch } from './recents'
import { Results, type Ways } from './Results'
import { searchOrigin } from './session'
import { Start, Tags } from './Start'
import type { Search } from './useSearch'

/** What the two screens do the same way with a result, and the windows that opens. `onPick`: a tap on one, which each does its own way. */
export function useWays(
  search: Search,
  onPick: Ways['onPick'],
): {
  ways: Ways
  windows: ReactNode
  /** Back to the screen the search was opened from. */
  leave: () => void
  /** Keeps the words among the recent searches: a result of theirs was opened. */
  remember: () => void
  /** Opens an attachment by itself. */
  view: (media: Media) => void
} {
  const { today, asked, found, index, query, toggleOpen, list } = search
  const navigate = useNavigate()
  const [acting, setActing] = useState<Entry>()
  const [viewing, setViewing] = useState<Media>()
  const pick = useRef(onPick)
  useLayoutEffect(() => {
    pick.current = onPick
  })
  const { chosen } = list
  // The same while the list is the same: a letter typed shows at once, without drawing again a list that hasn't changed.
  const ways = useMemo<Ways>(
    () => ({
      address: (target) => ('media' in target ? undefined : withSearch(pageAddress(target.page, today, target.line), query)),
      onPick: (stop, event) => pick.current(stop, event),
      onSign: (entry) => {
        feedback('type')
        // A day of a repetition nobody opened yet is written first, as opening its page does.
        if (entry.updatedAt === 0 && entry.date) void ensureRepeats(entry.date).then(() => setActing(entry))
        else setActing(entry)
      },
      onToggle: toggleOpen,
      chosen,
    }),
    [today, query, toggleOpen, chosen],
  )
  return {
    ways,
    leave: () => void navigate(searchOrigin()),
    windows: (
      <>
        {acting && <SignActions entry={index?.byId.get(acting.id) ?? acting} onClose={() => setActing(undefined)} />}
        {viewing && <Viewer media={viewing} onClose={() => setViewing(undefined)} />}
      </>
    ),
    remember: () => void rememberSearch(asFound(asked.text, found?.correction)),
    view: setViewing,
  }
}

/** What closes with Esc before it is the search's turn: a window, the bullets being marked, the family's other apps. */
const OPEN = '[role="dialog"], [data-closes-on-back], aside [aria-expanded="true"]'

/** Esc, when nothing over the screen (nor a line being written) takes it. */
export function useEscape(onEscape: () => void): void {
  const escape = useEffectEvent(onEscape)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector(OPEN)) escape()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

const quoted = (words: readonly string[]): string => words.map((word) => `“${word}”`).join(' e ')
const howMany = (count: number): string => `${count} ${count === 1 ? 'resultado' : 'resultados'}`

/** What is under the field: where to start while nothing is asked, else what was found. */
export function SearchList({ search, ways }: { search: Search; ways: Ways }) {
  const { today, asked, ask, asking, index, found, sections, more, list, showMore } = search
  if (!index || !found) return <SkeletonLines lines={4} />
  const typeTag = (tag: string) => ask({ text: asked.text.trim() ? withTag(asked.text, tag) : `#${tag} ` })
  const tags = found.tags.length > 0 && (
    <div className={found.count > 0 ? 'mb-(--g)' : undefined}>
      <Tags tags={found.tags} onTag={typeTag} />
    </div>
  )
  if (!asking) return tags || <Start index={index} onSearch={(text) => ask({ text })} onTag={typeTag} />
  const { words, count, unfiltered, correction } = found
  return (
    <>
      <p role="status" className="sr-only">
        {count === 0 && tags ? `${found.tags.length} ${found.tags.length === 1 ? 'tag' : 'tags'}` : howMany(count)}
      </p>
      {tags}
      {correction && (
        <p className="g-line mb-(--g) text-sm text-ink-2">
          Nada com {quoted(correction.typed)}. Mostrando <span className="font-medium text-ink">{quoted(correction.used)}</span>.
        </p>
      )}
      <Results index={index} words={words} today={today} open={list.open} ways={ways} sections={sections} more={more} onMore={showMore} />
      {count === 0 && (!tags || hasFilters(asked.filters)) && (
        <div className="text-sm text-ink-2">
          <p className="g-line">
            {!hasFilters(asked.filters)
              ? `Nada com “${asked.text.trim()}”.`
              : words.length > 0 && unfiltered > 0
                ? `Nada com estes filtros. Sem eles, há ${howMany(unfiltered)}.`
                : 'Nada com estes filtros.'}
          </p>
          {hasFilters(asked.filters) && (
            <Button size="sm" onClick={() => ask({ filters: NO_FILTERS })} className="mt-2">
              Tirar os filtros
            </Button>
          )}
        </div>
      )}
    </>
  )
}
