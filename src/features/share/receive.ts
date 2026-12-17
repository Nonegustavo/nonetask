import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { showToast } from '../../components/Toast'
import type { Attachment } from '../../db/types'
import { dayKey } from '../../lib/dates'
import { isAndroidApp } from '../../lib/platform'
import { addPhoto, normalizeUrl } from '../attachments/store'
import type { QuickEntry } from '../journal/logic'
import { addEntry } from '../journal/store'

/** What another app sent through Android's Compartilhar (android/.../ShareInPlugin.kt). */
export interface SharedIn {
  text: string
  subject: string
  files: { path: string; mime: string; name: string }[]
}

interface ShareInPlugin {
  discard(options: { path: string }): Promise<void>
  addListener(event: 'shared', listener: (shared: SharedIn) => void): Promise<PluginListenerHandle>
}

const ShareIn = registerPlugin<ShareInPlugin>('ShareIn')

const URL_IN_TEXT = /https?:\/\/[^\s<>"]+/i

/**
 * A shared text as a bullet, written in one line: a link goes attached (with the page's title, the
 * share's subject, as its name) and the words around it are the text. Without a link, the subject
 * comes before the text when it adds something.
 */
export function sharedBullet(shared: Pick<SharedIn, 'text' | 'subject'>): { text: string; attach: Attachment[] } {
  const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()
  const text = oneLine(shared.text)
  const subject = oneLine(shared.subject)
  const found = text.match(URL_IN_TEXT)?.[0]
  const url = found && normalizeUrl(found.replace(/[).,;!?]+$/, ''))
  if (url) {
    const words = oneLine(text.replace(found, ''))
    const label = subject && subject !== url ? subject : undefined
    return { text: words, attach: [{ kind: 'link', url, ...(label && { label }) }] }
  }
  if (subject && text && !text.includes(subject)) return { text: `${subject} — ${text}`, attach: [] }
  return { text: text || subject, attach: [] }
}

/** Writes what was shared as a note (–) at the end of today's page, its photos attached. */
export async function receiveShared(shared: SharedIn): Promise<void> {
  const bullet = sharedBullet(shared)
  const attach = [...bullet.attach]
  for (const file of shared.files) {
    try {
      const blob = await (await fetch(Capacitor.convertFileSrc(file.path))).blob()
      const media = await addPhoto(new File([blob], file.name, { type: file.mime }))
      attach.push({ kind: 'media', id: media.id })
    } catch {
      // A photo that can't be read is left out.
    } finally {
      void ShareIn.discard({ path: file.path }).catch(() => undefined)
    }
  }
  if (!bullet.text && attach.length === 0) return
  const quick: QuickEntry = { type: 'note', text: bullet.text, ...(attach.length > 0 && { attach }) }
  await addEntry({ log: 'daily', date: dayKey() }, quick)
}

/** In the Android app (from the APK that receives shares): each shared text, link or photo becomes a bullet of today. */
export function useSharedIn(): void {
  const navigate = useNavigate()
  useEffect(() => {
    if (!isAndroidApp() || !Capacitor.isPluginAvailable('ShareIn')) return
    let handle: PluginListenerHandle | undefined
    let gone = false
    void ShareIn.addListener('shared', (shared) => {
      receiveShared(shared)
        .then(() => {
          navigate('/')
          showToast({ message: 'Anotado em hoje.' })
        })
        .catch(() => showToast({ message: 'Não deu para anotar o que foi compartilhado.' }))
    }).then((h) => {
      if (gone) void h.remove()
      else handle = h
    })
    return () => {
      gone = true
      void handle?.remove()
    }
  }, [navigate])
}
