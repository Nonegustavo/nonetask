import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { patch } from '../../db/repo'
import { db, type NoneTaskDB } from '../../db/schema'
import type { Media } from '../../db/types'
import { extensionOf } from './image'

/**
 * The private bucket of Supabase Storage that keeps photos and audio, one folder per user. It is the one
 * NoneNote used (each user reads and writes only in their own folder); NoneTask's files go under `task/`.
 */
export const BUCKET = 'note-media'

/** What files.ts needs of Supabase Storage (a stand-in in the tests). */
export interface FileStore {
  upload(path: string, blob: Blob, mime: string): Promise<void>
  remove(path: string): Promise<void>
  download(path: string): Promise<Blob>
}

/** The file's type without its parameters ("audio/webm;codecs=opus" → "audio/webm"): the bucket lists plain types. */
export const plainType = (mime: string): string => mime.split(';')[0].trim()

/** Where an attachment's file goes: in the user's own folder, under task/, named by its id. */
export const pathOf = (userId: string, media: Pick<Media, 'id' | 'mime' | 'kind'>): string =>
  `${userId}/task/${media.id}.${extensionOf(media.mime ?? (media.kind === 'audio' ? 'audio/webm' : 'image/jpeg'))}`

/**
 * Sends the files made here to Storage (a file sent gets its `path`, which the other devices use to
 * fetch it), and takes out of Storage the ones deleted for good. Runs after each sync.
 */
export async function syncFiles(database: NoneTaskDB, store: FileStore, userId: string): Promise<number> {
  let done = 0
  let failed: unknown
  for (const row of await database.blobs.where('upload').equals(1).toArray()) {
    const media = await database.media.get(row.id)
    if (!media || media.gone) {
      await database.blobs.delete(row.id)
      continue
    }
    const path = pathOf(userId, media)
    try {
      await store.upload(path, row.blob, plainType(media.mime ?? row.blob.type))
    } catch (error) {
      // This file waits for the next sync; the others still go.
      failed ??= error
      continue
    }
    await database.blobs.update(row.id, { upload: 0 })
    await patch(database.media, row.id, { path })
    done++
  }
  for (const media of await database.media.toArray()) {
    if (!media.gone || !media.path) continue
    try {
      await store.remove(media.path)
    } catch (error) {
      failed ??= error
      continue
    }
    await patch(database.media, media.id, { path: undefined })
    done++
  }
  if (failed !== undefined) throw failed
  return done
}

/** Files being downloaded, so two screens showing one picture fetch it once. */
const downloads = new Map<string, Promise<void>>()
let fileStore: FileStore | undefined

/** Set by the sync controller once signed in, so files from other devices can be fetched. */
export function setFileStore(store: FileStore | undefined): void {
  fileStore = store
}

async function fetchFile(media: Media): Promise<void> {
  if (!media.path || !fileStore) return
  const running = downloads.get(media.id)
  if (running) return running
  const job = fileStore
    .download(media.path)
    .then((blob) => db.blobs.put({ id: media.id, blob, upload: 0 }))
    .then(() => undefined)
    .finally(() => downloads.delete(media.id))
  downloads.set(media.id, job)
  return job
}

export type FileState = { url: string } | { waiting: 'download' | 'elsewhere' | 'failed' }

/**
 * A photo's or audio's address for <img> or <audio>: from this device, or downloaded once (and kept)
 * when it came from another device. "elsewhere" while the other device hasn't sent it yet.
 */
export function useFileUrl(media: Media): FileState {
  const row = useLiveQuery(() => db.blobs.get(media.id), [media.id])
  const [url, setUrl] = useState<string>()
  const [failed, setFailed] = useState(false)
  const blob = row?.blob
  useEffect(() => {
    if (!blob) return
    const address = URL.createObjectURL(blob)
    setUrl(address)
    return () => URL.revokeObjectURL(address)
  }, [blob])
  useEffect(() => {
    if (row !== undefined || !media.path) return
    let live = true
    fetchFile(media).catch(() => {
      if (live) setFailed(true)
    })
    return () => {
      live = false
    }
    // Downloads once per file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row, media.id, media.path])
  if (blob && url) return { url }
  if (failed) return { waiting: 'failed' }
  return { waiting: media.path ? 'download' : 'elsewhere' }
}
