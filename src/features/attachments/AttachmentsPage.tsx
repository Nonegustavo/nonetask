import { Page } from '../../components/ui'
import { MediaLibrary } from './MediaLibrary'

/** Ajustes > Anexos: every photo, audio and drawing, to open, rename, redraw or send to the trash. */
export default function AttachmentsPage() {
  return (
    <Page title="Anexos" subtitle="Fotos, áudios e desenhos" back={{ to: '/ajustes', label: 'Ajustes' }} wide>
      <article className="paper flex-1" aria-label="Anexos">
        <div className="rounded-xl bg-paper">
          <MediaLibrary />
        </div>
      </article>
    </Page>
  )
}
