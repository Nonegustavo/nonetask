import { AudioLines, CalendarDays, CalendarRange, ChevronDown, Image, Link2, PenLine, Pencil, StickyNote, type LucideIcon } from 'lucide-react'
import { memo, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { cx } from '../../components/ui'
import type { DayKey, Entry, Media } from '../../db/types'
import { Cover } from '../collections/Cover'
import { LineText } from '../journal/Bullets'
import { Tinted } from '../journal/Formatted'
import { MarkText } from '../journal/MarkControls'
import { entryMarks } from '../journal/marks'
import { Sign, signShape } from '../journal/Sign'
import { markWords, phraseAround } from './marking'
import type { Word } from './query'
import {
  againLabel,
  allDatesKey,
  datesKey,
  datesOf,
  pageLine,
  placeOf,
  rowDate,
  sectionTitle,
  stopOfDate,
  targetOf,
  textOf,
  underOf,
  whatBecame,
  type Row,
  type Section,
  type Stop,
  type Target,
} from './rows'
import type { Carried, EntryResult, PageResult, ReflectionResult, SearchIndex } from './search'

/** What the list does with what is tapped on it, which each of the search's two screens does its way. */
export interface Ways {
  /** The page something leads to; undefined for an attachment, which is seen by itself. */
  address: (target: Target) => string | undefined
  onPick: (stop: Stop, event: MouseEvent<HTMLElement>) => void
  /** A tap on a bullet's sign. */
  onSign: (entry: Entry) => void
  /** Opens a group, or the dates of a result, or puts them away again. */
  onToggle: (key: string) => void
  /** What is open beside the list, on the computer. */
  chosen?: string
}

/** What every line of the list needs to be drawn. */
interface Lines {
  index: SearchIndex
  words: readonly Word[]
  today: DayKey
  open: ReadonlySet<string>
  ways: Ways
}

/** The results, by groups, each line on the grid as the page it is from would have it. Drawn again only when something of the list changes. */
export const Results = memo(function Results({ sections, more, onMore, ...lines }: Lines & { sections: Section[]; more: number; onMore: () => void }) {
  const { today, ways } = lines
  return (
    <>
      {sections.map(({ key, rows, more }, i) => (
        <section key={key} aria-label={sectionTitle(key, today)} className={i > 0 ? 'mt-(--g)' : undefined}>
          <h2 className="g-line text-sm font-medium text-ink-2 first-letter:uppercase">{sectionTitle(key, today)}</h2>
          <ul>
            {rows.map((row) => (
              <Line key={row.key} row={row} group={key} {...lines} />
            ))}
          </ul>
          {more > 0 && <MoreButton onClick={() => ways.onToggle(key)}>mais {more}</MoreButton>}
        </section>
      ))}
      {more > 0 && (
        <div className="mt-(--g)">
          <MoreButton onClick={onMore}>Mostrar mais ({more})</MoreButton>
        </div>
      )}
    </>
  )
})

function MoreButton({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cx('g-line ml-(--g) rounded-md text-sm font-medium text-accent-ink hover:underline', className)}>
      {children}
    </button>
  )
}

/** What of the list leads somewhere: a link to its page or, for an attachment by itself, a button. */
function Way({ stop, ways, className, children }: { stop: Stop; ways: Ways; className?: string; children: ReactNode }) {
  const address = ways.address(stop.target)
  const props = {
    'data-stop': stop.key,
    'aria-current': ways.chosen === stop.key || undefined,
    onClick: (event: MouseEvent<HTMLElement>) => ways.onPick(stop, event),
    // The room kept around it when it is brought into sight: a line more shows, of where the list goes on.
    className: cx('min-w-0 flex-1 scroll-my-(--g) rounded-md text-left outline-offset-0', className),
  }
  return address ? (
    <Link to={address} draggable={false} {...props}>
      {children}
    </Link>
  ) : (
    <button type="button" {...props}>
      {children}
    </button>
  )
}

function Line({ row, group, ...lines }: Lines & { row: Row; group: Section['key'] }) {
  if (row.kind === 'entry') return <EntryLine result={row} group={group} {...lines} />
  if (row.kind === 'reflection') return <ReflectionLine result={row} group={group} {...lines} />
  return <PageLine row={row} {...lines} />
}

/** A line of the list: what goes in the sign's square, then the text with its date at the end, and what helps to recognise it under it. */
function Shell({
  stop,
  square,
  margin,
  text,
  date,
  row,
  after,
  index,
  words,
  ways,
}: Pick<Lines, 'index' | 'words' | 'ways'> & {
  stop: Stop
  square: ReactNode
  /** What goes in the margin, before the square (the signifiers). */
  margin?: ReactNode
  text: ReactNode
  date: string
  row: Row
  after?: ReactNode
}) {
  return (
    <li className="relative">
      <div className={cx('relative flex items-start rounded-md', ways.chosen === stop.key ? 'bg-accent/15' : 'hover:bg-surface-2/70')}>
        {margin}
        {square}
        <Way stop={stop} ways={ways}>
          <span className="flex items-start gap-3">
            <span className="g-line min-w-0 flex-1 wrap-break-word">{text}</span>
            {date && <span className="g-line shrink-0 pr-1 text-xs text-muted tabular-nums">{date}</span>}
          </span>
          {underOf(row, words, index).map((under, i) => {
            const Icon = under.in && CARRIED_ICON[under.in]
            return (
              <span key={i} className="g-line flex items-start gap-1.5 pr-1 text-[13px] text-ink-2">
                {Icon && <Icon size={13} aria-hidden className="mt-[calc(var(--g)/2-6px)] shrink-0 text-muted" />}
                <span className="min-w-0 wrap-break-word">
                  <Tinted text={under.text} found={under.found} />
                </span>
              </span>
            )
          })}
        </Way>
      </div>
      {after}
    </li>
  )
}

const CARRIED_ICON: Record<Carried['in'], LucideIcon> = { link: Link2, photo: Image, audio: AudioLines, drawing: PenLine, note: StickyNote }

/** How a bullet's sign is coloured, as on its page. */
const signColor = (entry: Entry): string => (entry.status !== 'open' ? 'text-muted' : entry.type === 'note' ? 'text-ink-2' : 'text-accent-ink')

/** A bullet found: a tap on its sign opens what can be done with it, on its text the page at it, and on what is said of its other dates, those. */
function EntryLine({ result, group, ...lines }: Lines & { result: EntryResult; group: Section['key'] }) {
  const { index, words, today, open, ways } = lines
  const { entry } = result
  const { text, found } = textOf(entry, words, index)
  const again = againLabel(result)
  const opened = open.has(datesKey(result.key))
  const dates = datesOf(result, open, today)
  const marks = entryMarks(entry)
  const said = text || 'anotação sem texto'
  return (
    <Shell
      {...lines}
      row={result}
      stop={{ key: result.key, target: targetOf(result) }}
      margin={
        marks.length > 0 && (
          <span className="absolute top-0 -left-(--g) flex h-(--g) w-(--g) items-center justify-center font-semibold text-accent-ink">
            <MarkText marks={marks} />
          </span>
        )
      }
      square={
        <button type="button" aria-label={`Ações: ${said}`} onClick={() => ways.onSign(entry)} className={cx('g-cell rounded-md hover:bg-surface-2', signColor(entry))}>
          <Sign shape={signShape(entry.type, entry.status)} />
        </button>
      }
      text={
        <span className={cx((entry.status !== 'open' || !text) && 'text-muted')}>
          <LineText
            entry={{ ...entry, text: said }}
            struck={entry.status === 'cancelled'}
            found={found}
            timeFound={words.some((word) => word.starts && entry.time?.startsWith(word.starts))}
          />
        </span>
      }
      date={rowDate(entry, group, today)}
      after={
        (again.rule || again.dates) && (
          <div className="ml-(--g)">
            {again.dates ? (
              <button
                type="button"
                aria-expanded={opened}
                onClick={() => ways.onToggle(datesKey(result.key))}
                className="g-line flex items-center gap-1 rounded-md text-[13px] text-ink-2 hover:text-ink"
              >
                {[again.rule, again.dates].filter(Boolean).join(', ')}
                <ChevronDown size={14} aria-hidden className={cx('shrink-0 transition-transform duration-200 ease-out', opened && 'rotate-180')} />
              </button>
            ) : (
              <p className="g-line text-[13px] text-ink-2">{again.rule}</p>
            )}
            {opened && (
              <ul aria-label={`Outras datas de ${said}`} className="border-l border-line pl-1.5">
                {dates.shown.map((other) => {
                  const stop = stopOfDate(result.key, other)
                  return (
                    <li key={other.id} className={cx('flex rounded-md', ways.chosen === stop.key ? 'bg-accent/15' : 'hover:bg-surface-2/70')}>
                      <Way stop={stop} ways={ways} className="g-line flex items-center text-[13px]">
                        <span className={signColor(other)}>
                          <Sign shape={signShape(other.type, other.status)} />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-ink-2">{whatBecame(other, today)}</span>
                        <span className="shrink-0 truncate pr-1 pl-3 text-xs text-muted tabular-nums">{placeOf(other, index, today)}</span>
                      </Way>
                    </li>
                  )
                })}
                {dates.more > 0 && <MoreButton onClick={() => ways.onToggle(allDatesKey(result.key))}>mais {dates.more}</MoreButton>}
              </ul>
            )}
          </div>
        )
      }
    />
  )
}

function ReflectionLine({ result, group, ...lines }: Lines & { result: ReflectionResult; group: Section['key'] }) {
  const { text, found } = phraseAround(result.reflection.text, lines.words)
  return (
    <Shell
      {...lines}
      row={result}
      stop={{ key: result.key, target: targetOf(result) }}
      square={
        <span className="g-cell flex items-center justify-center text-ink-2">
          <Pencil size={15} aria-hidden />
        </span>
      }
      text={<Tinted text={text} found={found} />}
      date={rowDate(result.reflection, group, lines.today)}
    />
  )
}

const MEDIA_ICON: Record<Media['kind'], LucideIcon> = { photo: Image, audio: AudioLines, drawing: PenLine }

/** A page found by its name or its date, or an attachment in no bullet. */
function PageLine({ row, ...lines }: Lines & { row: PageResult }) {
  const { text, kind } = pageLine(row, lines.today)
  const Icon = row.kind === 'day' ? CalendarDays : row.kind === 'month' ? CalendarRange : row.kind === 'media' ? MEDIA_ICON[row.media.kind] : undefined
  // A day and a month are found by what the words mean, not by how they are written.
  const found = row.kind === 'collection' || row.kind === 'media' ? markWords(text, lines.words) : []
  return (
    <Shell
      {...lines}
      row={row}
      stop={{ key: row.key, target: targetOf(row) }}
      square={
        <span className="g-cell flex items-center justify-center text-ink-2">
          {row.kind === 'collection' ? <Cover collection={row.collection} size={22} className="rounded-md [&>span]:text-[13px]" /> : Icon && <Icon size={16} aria-hidden />}
        </span>
      }
      text={
        <span className="block font-display font-semibold first-letter:uppercase">
          <Tinted text={text} found={found} />
        </span>
      }
      date={kind}
    />
  )
}
