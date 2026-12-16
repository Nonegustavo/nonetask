import { useLiveQuery } from 'dexie-react-hooks'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { Confirm, Modal } from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { Button, IconButton, Page, TextInput } from '../../components/ui'
import { usePage } from '../../db/hooks'
import { db } from '../../db/schema'
import { Bullets } from '../journal/Bullets'
import { deleteCollection, renameCollection, restoreCollection } from './store'

/** One collection: its bullets on the dot grid, written like a day's page. Renamed or deleted from the top. */
export default function CollectionPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  // null: read, and not there.
  const collection = useLiveQuery(async () => (await db.collections.get(id)) ?? null, [id])
  const entries = usePage({ log: 'collection', collection: id })
  const [renaming, setRenaming] = useState<string>()
  const [deleting, setDeleting] = useState(false)

  if (collection === null || collection?.deleted) return <Navigate to="/colecoes" replace />

  const remove = async () => {
    const removed = await deleteCollection(id)
    navigate('/colecoes', { replace: true })
    if (removed) toast({ message: 'Coleção apagada', action: { label: 'Desfazer', onClick: () => void restoreCollection(removed) } })
  }

  return (
    <Page
      title={collection?.title ?? ''}
      back={{ to: '/colecoes', label: 'Coleções' }}
      actions={
        <>
          <IconButton label="Renomear" onClick={() => setRenaming(collection?.title ?? '')}>
            <Pencil size={19} />
          </IconButton>
          <IconButton label="Apagar coleção" onClick={() => setDeleting(true)}>
            <Trash2 size={19} />
          </IconButton>
        </>
      }
    >
      <article className="paper" aria-label={collection?.title ?? 'Coleção'}>
        <Bullets page={{ log: 'collection', collection: id }} entries={entries} empty="" adder={{ placeholder: 'Escreva aqui…' }} />
      </article>

      <Modal open={renaming !== undefined} title="Renomear coleção" onClose={() => setRenaming(undefined)}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!renaming?.trim()) return
            void renameCollection(id, renaming).then(() => setRenaming(undefined))
          }}
        >
          <TextInput value={renaming ?? ''} onChange={(event) => setRenaming(event.target.value)} aria-label="Nome da coleção" autoFocus />
          <Button type="submit" variant="primary" className="mt-4 w-full" disabled={!renaming?.trim()}>
            Salvar
          </Button>
        </form>
      </Modal>

      {deleting && (
        <Confirm
          title="Apagar coleção?"
          message={`"${collection?.title ?? ''}" e tudo o que está nela saem do NoneTask. Dá para desfazer logo depois.`}
          confirmLabel="Apagar"
          danger
          onConfirm={() => void remove()}
          onClose={() => setDeleting(false)}
        />
      )}
    </Page>
  )
}
