import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { IconButton, TextInput } from '../../components/ui'
import { tapFeedback } from '../../lib/haptics'
import { parseQuick, type JournalPage } from './logic'
import { addEntry } from './store'

/**
 * One line of rapid logging: what's typed goes to the end of the page. The field stays open, so a few
 * bullets in a row need no tap between them.
 */
export function QuickAdd({
  page,
  placeholder = 'Anotar… (o evento, - nota, * importante)',
  autoFocus,
}: {
  page: JournalPage
  placeholder?: string
  autoFocus?: boolean
}) {
  const [text, setText] = useState('')
  const quick = parseQuick(text)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!quick) return
    tapFeedback()
    void addEntry(page, quick)
    setText('')
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <TextInput
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label="Nova anotação"
        enterKeyHint="done"
        autoComplete="off"
        autoFocus={autoFocus}
      />
      <IconButton label="Anotar" type="submit" disabled={!quick} className="bg-accent text-white hover:bg-accent hover:brightness-110">
        <Plus size={20} />
      </IconButton>
    </form>
  )
}
