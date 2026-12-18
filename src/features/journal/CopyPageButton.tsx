import { Copy } from 'lucide-react'
import { useToast } from '../../components/Toast'
import { IconButton } from '../../components/ui'
import { copyPage } from './copyPage'
import type { JournalPage } from './logic'

/** Copies the page as it shows (title, bullets and reflection; without what's done when it's hidden) to the clipboard, as text. */
export function CopyPageButton({ page, title, reflectionId, hideDone }: { page: JournalPage; title: string; reflectionId?: string; hideDone?: boolean }) {
  const toast = useToast()
  return (
    <IconButton
      label="Copiar a página"
      onClick={() => void copyPage(page, title, reflectionId, hideDone).then((ok) => toast({ message: ok ? 'Página copiada' : 'Não deu para copiar' }))}
    >
      <Copy size={18} />
    </IconButton>
  )
}
