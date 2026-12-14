import { NotebookText } from 'lucide-react'
import type { NoteRef } from '../../db/types'
import { isAndroidApp } from '../../lib/platform'
import { cx } from '../../components/ui'

/** The NoneNote note on its website. */
export const noteWebUrl = (id: string): string => `https://nonegustavo.github.io/nonenote/#/nota/${encodeURIComponent(id)}`

/** The NoneNote note in its Android app. */
export const noteAppUrl = (id: string): string => `nonenote://app/nota/${encodeURIComponent(id)}`

/**
 * Opens a NoneNote note: in the Android app, NoneNote's own app straight on the note, and its website
 * when NoneNote isn't installed (nothing took the address, so the page is still on screen a moment
 * later); anywhere else, the website in a new tab.
 */
export function openNote(id: string): void {
  if (!isAndroidApp()) {
    window.open(noteWebUrl(id), '_blank', 'noopener')
    return
  }
  window.location.href = noteAppUrl(id)
  window.setTimeout(() => {
    if (document.visibilityState === 'visible') window.open(noteWebUrl(id), '_blank', 'noopener')
  }, 1500)
}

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
