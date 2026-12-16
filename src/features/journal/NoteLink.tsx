import { NotebookText } from 'lucide-react'
import type { DayKey, NoteRef } from '../../db/types'
import { isAndroidApp } from '../../lib/platform'
import { cx } from '../../components/ui'

/** The NoneNote note on its website. */
export const noteWebUrl = (id: string): string => `https://nonegustavo.github.io/nonenote/#/nota/${encodeURIComponent(id)}`

/** The NoneNote note in its Android app. */
export const noteAppUrl = (id: string): string => `nonenote://app/nota/${encodeURIComponent(id)}`

/** A day's own note on NoneNote's website: NoneNote makes it the first time it's opened. */
export const dailyNoteWebUrl = (day: DayKey): string => `https://nonegustavo.github.io/nonenote/#/dia/${day}`

/** A day's own note in NoneNote's Android app. */
export const dailyNoteAppUrl = (day: DayKey): string => `nonenote://app/dia/${day}`

/**
 * Opens a page of NoneNote: in the Android app, NoneNote's own app, and its website when NoneNote isn't
 * installed (nothing took the address, so the page is still on screen a moment later); anywhere else,
 * the website in a new tab.
 */
function openNoneNote(appUrl: string, webUrl: string): void {
  if (!isAndroidApp()) {
    window.open(webUrl, '_blank', 'noopener')
    return
  }
  window.location.href = appUrl
  window.setTimeout(() => {
    if (document.visibilityState === 'visible') window.open(webUrl, '_blank', 'noopener')
  }, 1500)
}

/** Opens a NoneNote note, straight on the note. */
export const openNote = (id: string): void => openNoneNote(noteAppUrl(id), noteWebUrl(id))

/** Opens the NoneNote note of a day (the day shown, not always today). */
export const openDailyNote = (day: DayKey): void => openNoneNote(dailyNoteAppUrl(day), dailyNoteWebUrl(day))

/** The small sign at the end of a line that came from a NoneNote note; tapping it opens the note. */
export function NoteLink({ note, className }: { note: NoteRef; className?: string }) {
  const title = note.title.trim()
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        openNote(note.id)
      }}
      aria-label={title ? `Abrir a nota ${title} no NoneNote` : 'Abrir a nota no NoneNote'}
      title={title ? `Nota: ${title}` : 'Nota do NoneNote'}
      className={cx('g-cell flex shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-accent-ink', className)}
    >
      <NotebookText size={16} aria-hidden />
    </button>
  )
}

/** The button on a day's page that opens that day's note in NoneNote. */
export function DailyNoteButton({ day, className }: { day: DayKey; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => openDailyNote(day)}
      aria-label="Abrir a nota do dia no NoneNote"
      title="Nota do dia"
      className={cx(
        'flex h-(--g) shrink-0 items-center gap-1.5 rounded-md bg-paper px-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-accent-ink',
        className,
      )}
    >
      <NotebookText size={16} aria-hidden />
      {/* On a narrow phone the day's name needs the room: the icon alone, its name for screen readers. */}
      <span className="hidden sm:inline">Nota do dia</span>
    </button>
  )
}
