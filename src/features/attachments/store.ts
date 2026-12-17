import { notifyLocalChange } from '../../db/events'
import { mutate, patch, remove, save } from '../../db/repo'
import { db, type NoneTaskDB } from '../../db/schema'
import type { Attachment, Drawing, Media } from '../../db/types'
import { newId } from '../../lib/ids'
import { plainType } from './files'
import { shrinkPicture } from './image'

/** The bucket takes files up to this size. */
export const MAX_BYTES = 25 * 1024 * 1024

/** The audio types the bucket takes (a recording is one of these). */
const AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/wav']

/** The attachments area: every photo, audio and drawing, newest first (deleted ones left out). */
export const libraryOrder = (rows: Media[]): Media[] => rows.filter((row) => !row.deleted && !row.gone).sort((a, b) => b.updatedAt - a.updatedAt)

/** Keeps a file's bytes on this device, to be sent to the storage on the next sync. */
async function keepFile(database: NoneTaskDB, media: Media, blob: Blob): Promise<Media> {
  await database.transaction('rw', database.media, database.blobs, async () => {
    await database.blobs.put({ id: media.id, blob, upload: 1 })
    await database.media.put(media)
  })
  notifyLocalChange()
  return media
}

const fresh = (fields: Omit<Media, 'id' | 'updatedAt' | 'deleted' | 'dirty'>): Media => ({
  ...fields,
  id: newId(),
  updatedAt: Date.now(),
  deleted: 0,
  dirty: 1,
})

/** A photo from the camera or the gallery, made small first. */
export async function addPhoto(file: File, database: NoneTaskDB = db): Promise<Media> {
  const picture = await shrinkPicture(file)
  return keepFile(database, fresh({ kind: 'photo', name: file.name.replace(/\.[^.]+$/, '') || undefined, mime: picture.mime }), picture.blob)
}

/** An audio recorded here or picked from the files. Throws, with words for the screen, when it can't be kept. */
export async function addAudio(
  blob: Blob,
  name?: string,
  seconds?: number,
  database: NoneTaskDB = db,
  /** What was said, as written down while recording. */
  transcript?: string,
): Promise<Media> {
  const mime = plainType(blob.type || 'audio/webm')
  if (!AUDIO_TYPES.includes(mime)) throw new Error('Esse tipo de áudio não dá para guardar. Use m4a, mp3, ogg, webm, aac ou wav.')
  if (blob.size > MAX_BYTES) throw new Error('O áudio passa de 25 MB.')
  const said = transcript?.trim()
  return keepFile(
    database,
    fresh({ kind: 'audio', name, mime, ...(seconds !== undefined && { seconds: Math.round(seconds) }), ...(said && { transcript: said }) }),
    blob,
  )
}

/** A drawing (kept as its strokes, synced like any row: no file). */
export const addDrawing = (drawing: Drawing, database: NoneTaskDB = db): Promise<Media> =>
  save(database.media, { kind: 'drawing', drawing })

export const redraw = (id: string, drawing: Drawing, database: NoneTaskDB = db) => patch(database.media, id, { drawing })

export const renameMedia = (id: string, name: string, database: NoneTaskDB = db) => patch(database.media, id, { name: name.trim() || undefined })

/** To the trash, like everything else: the bullets keep pointing at it, and it comes back with them. */
export const deleteMedia = (id: string, database: NoneTaskDB = db) => remove(database.media, id)

/** Two attachments that are the same thing (a link already there isn't added twice). */
export const sameAttachment = (a: Attachment, b: Attachment): boolean =>
  a.kind === b.kind &&
  (a.kind === 'link' ? a.url === (b as typeof a).url : a.kind === 'day' ? a.date === (b as typeof a).date : a.id === (b as { id: string }).id)

/** Adds an attachment to a bullet (once). */
export const attachTo = (entryId: string, attachment: Attachment, database: NoneTaskDB = db) =>
  mutate(database.entries, entryId, (entry) =>
    (entry.attach ?? []).some((a) => sameAttachment(a, attachment)) ? entry : { ...entry, attach: [...(entry.attach ?? []), attachment] },
  )

/** Takes an attachment off a bullet (a photo stays in the attachments area). */
export const detach = (entryId: string, index: number, database: NoneTaskDB = db) =>
  mutate(database.entries, entryId, (entry) => {
    const attach = (entry.attach ?? []).filter((_, i) => i !== index)
    return { ...entry, attach: attach.length ? attach : undefined }
  })

/**
 * A link as typed: "exemplo.com" gets https://. Undefined when it isn't a web address.
 */
export function normalizeUrl(text: string): string | undefined {
  const trimmed = text.trim()
  if (!trimmed || /\s/.test(trimmed)) return undefined
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
    if (!url.hostname.includes('.')) return undefined
    return url.href
  } catch {
    return undefined
  }
}

/** A link's short name: its label, or the site without www. */
export const linkName = (attachment: { url: string; label?: string }): string => {
  if (attachment.label) return attachment.label
  try {
    return new URL(attachment.url).hostname.replace(/^www\./, '')
  } catch {
    return attachment.url
  }
}

/** What a photo, audio or drawing is called where it shows. */
export const mediaName = (media: Media): string => media.name ?? (media.kind === 'photo' ? 'Foto' : media.kind === 'audio' ? 'Áudio' : 'Desenho')
