import { Modal } from '../../components/Modal'
import type { Drawing } from '../../db/types'
import { MediaLibrary } from '../attachments/MediaLibrary'

/** The drawings of the attachments, to start a collection's cover from one of them (a copy: the attachment stays as it is). */
export function CoverLibrary({ onPick, onClose }: { onPick: (drawing: Drawing) => void; onClose: () => void }) {
  return (
    <Modal open title="Desenhos dos anexos" onClose={onClose}>
      <MediaLibrary only="drawing" pickVerb="Usar" onPick={(media) => media.drawing && onPick(media.drawing)} />
    </Modal>
  )
}
