import { db } from '../../db/schema'
import type { Entry } from '../../db/types'
import { bulletSign, collapseLines, hideDoneLines, isOn, pageLines, type JournalPage } from './logic'
import { entryMarks } from './marks'

/** What a bullet's attachments say in plain text, after it. */
export function attachText(entry: Pick<Entry, 'attach'>, titles: Map<string, string>, media: Map<string, string>): string {
  return (entry.attach ?? [])
    .map((a) => {
      if (a.kind === 'link') return a.label ? `${a.label} (${a.url})` : a.url
      if (a.kind === 'day') return `dia ${a.date.split('-').reverse().join('/')}`
      if (a.kind === 'collection') return `coleção ${titles.get(a.id) ?? ''}`.trim()
      return media.get(a.id) ?? 'anexo'
    })
    .map((text) => ` [${text}]`)
    .join('')
}

/**
 * A page as text, to paste anywhere: its title, then each bullet on its line with its signifiers, its
 * sign and its time, two spaces more for each level under another, and the reflection at the end.
 * With `hideDone`, only what the page shows: what's done is left off, as on the screen.
 */
export function pageText(
  title: string,
  entries: Entry[],
  reflection?: string,
  titles: Map<string, string> = new Map(),
  media: Map<string, string> = new Map(),
  hideDone = false,
): string {
  const all = pageLines(entries)
  // As the page shows it: without what's folded away (and without what's done, when that's hidden).
  const lines = collapseLines(hideDone ? hideDoneLines(all) : all).map(({ entry, depth }) => lineText(entry, depth, titles, media))
  return [title, '', ...lines, ...(reflection?.trim() ? ['', `Reflexão: ${reflection.trim()}`] : [])].join('\n').trimEnd() + '\n'
}

/** One bullet as a line of text: two spaces for each level, its signifiers, its sign, its time and its words. */
function lineText(entry: Entry, depth: number, titles: Map<string, string>, media: Map<string, string>): string {
  const marks = entryMarks(entry).join('')
  const time = entry.time ? `${entry.time} ` : ''
  const text = entry.status === 'cancelled' ? `~~${entry.text}~~` : entry.text
  return `${'  '.repeat(depth)}${marks ? `${marks} ` : ''}${bulletSign(entry)} ${time}${text}${attachText(entry, titles, media)}`
}

/**
 * Several bullets as text, in the page's order, each with the bullets under it (as one copied alone), once each:
 * one marked along with the bullet it hangs from isn't written twice. The leftmost of them starts at the left.
 */
export function bulletsText(ids: ReadonlySet<string>, entries: Entry[], titles: Map<string, string> = new Map(), media: Map<string, string> = new Map()): string {
  const taken: { entry: Entry; depth: number }[] = []
  // How deep the marked bullet is that the lines now going by hang under.
  let under: number | undefined
  for (const line of pageLines(entries)) {
    if (under !== undefined && line.depth <= under) under = undefined
    if (under === undefined && !ids.has(line.entry.id)) continue
    under ??= line.depth
    taken.push(line)
  }
  if (taken.length === 0) return ''
  const base = Math.min(...taken.map((line) => line.depth))
  return taken.map(({ entry, depth }) => lineText(entry, depth - base, titles, media)).join('\n') + '\n'
}

const MEDIA_NAME = { photo: 'foto', audio: 'áudio', drawing: 'desenho' } as const

/** Copies a bullet with the bullets under it. Resolves false when the device didn't let it. */
export const copyBullet = (page: JournalPage, id: string): Promise<boolean> => copyBullets(page, [id])

/** Copies several bullets, each with the bullets under it. Resolves false when the device didn't let it. */
export async function copyBullets(page: JournalPage, ids: string[]): Promise<boolean> {
  const entries = (await db.entries.toArray()).filter((e) => isOn(e, page))
  const titles = new Map((await db.collections.toArray()).map((c) => [c.id, c.title]))
  const media = new Map((await db.media.toArray()).map((m) => [m.id, m.name || MEDIA_NAME[m.kind]]))
  try {
    await navigator.clipboard.writeText(bulletsText(new Set(ids), entries, titles, media))
    return true
  } catch {
    return false
  }
}

/**
 * Copies a page to the clipboard, as it is on the screen: with `hideDone`, without what's done (and
 * without the reflection, which the day page hides then too). Resolves false when the device didn't let it.
 */
export async function copyPage(page: JournalPage, title: string, reflectionId?: string, hideDone = false): Promise<boolean> {
  const entries = (await db.entries.toArray()).filter((e) => isOn(e, page))
  const reflection = reflectionId && !hideDone ? (await db.reflections.get(reflectionId))?.text : undefined
  const titles = new Map((await db.collections.toArray()).map((c) => [c.id, c.title]))
  const media = new Map((await db.media.toArray()).map((m) => [m.id, m.name || MEDIA_NAME[m.kind]]))
  try {
    await navigator.clipboard.writeText(pageText(title, entries, reflection, titles, media, hideDone))
    return true
  } catch {
    return false
  }
}
