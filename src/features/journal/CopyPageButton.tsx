import { Copy } from 'lucide-react'
import { useToast } from '../../components/Toast'
import { IconButton } from '../../components/ui'
import { copyPage } from './copyPage'
import type { JournalPage } from './logic'

/** Copies the whole page (title, bullets and reflection) to the clipboard, as text. */
export function CopyPageButton({ page, title, reflectionId }: { page: JournalPage; title: string; reflectionId?: string }) {
  const toast = useToast()
  return (
    <IconButton
      label="Copiar a página"
      onClick={() => void copyPage(page, title, reflectionId).then((ok) => toast({ message: ok ? 'Página copiada' : 'Não deu para copiar' }))}
    >
      <Copy size={18} />
    </IconButton>
  )
}
