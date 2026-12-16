import Dexie, { type Table } from 'dexie'
import type { LinkedApp, MirrorRow } from '../features/linked/items'
import type { RemoteRecord } from '../sync/engine'
import type { Collection, Entry, Media, Reflection, Settings, Synced } from './types'

/** Tables mirrored to the server. Each name doubles as the remote `collection`. */
export const SYNCED_TABLES = ['settings', 'entries', 'reflections', 'collections', 'media'] as const

export type SyncedTableName = (typeof SYNCED_TABLES)[number]

export const isSyncedTable = (name: string): name is SyncedTableName =>
  (SYNCED_TABLES as readonly string[]).includes(name)

/** Local-only key/value rows (sync cursor and the like). */
export interface MetaRow {
  key: string
  value: unknown
}

/** A photo's or an audio's bytes on this device; `upload` 1 while they haven't reached the storage. */
export interface BlobRow {
  id: string
  blob: Blob
  upload: 0 | 1
}

/**
 * A change to another app's row made here (a habit checked, a bill paid), waiting to reach the server.
 * Keyed like the mirror row it changes, so a second tap before it goes replaces the first.
 */
export interface OutboxRow {
  key: string
  app: LinkedApp
  record: RemoteRecord
}

export const SETTINGS_ID = 'settings'

/** Meta key holding the last server rev this device has pulled. */
export const PULL_CURSOR = 'pullCursor'

export const DEFAULT_SETTINGS: Omit<Settings, keyof Synced> = {
  theme: 'system',
  staleAfter: 3,
  signifiers: [
    { symbol: '*', meaning: 'Prioridade' },
    { symbol: '!', meaning: 'Inspiração' },
  ],
  calendarView: 'list',
}

// Seeded rows use fixed ids and updatedAt 0: every device creates the same rows,
// and any edit synced from another device replaces them.
const seedMeta = { updatedAt: 0, deleted: 0, dirty: 0 } as const

export class NoneTaskDB extends Dexie {
  settings!: Table<Settings, string>
  entries!: Table<Entry, string>
  reflections!: Table<Reflection, string>
  collections!: Table<Collection, string>
  media!: Table<Media, string>
  blobs!: Table<BlobRow, string>
  meta!: Table<MetaRow, string>
  /** What this device keeps of NoneFit's and NoneCash's rows for the day's page (not synced as this app's own). */
  mirror!: Table<MirrorRow, string>
  outbox!: Table<OutboxRow, string>

  constructor(name = 'nonetask') {
    super(name)
    // When adding a synced table, bump the version and delete the pull cursor in
    // the upgrade, so records that newer clients already pushed get pulled again.
    this.version(1).stores({
      settings: 'id, dirty',
      entries: 'id, date, month, log, status, dirty',
      reflections: 'id, dirty',
      meta: 'key',
    })
    // The other apps' rows (habits, workouts, bills) and the changes made to them here; local only.
    this.version(2).stores({
      mirror: 'key, [app+collection]',
      outbox: 'key',
    })
    // Collections: their own synced table, and their bullets found by the collection.
    this.version(3)
      .stores({
        entries: 'id, date, month, log, status, dirty, collection',
        collections: 'id, dirty',
      })
      .upgrade((tx) => tx.table('meta').delete(PULL_CURSOR))
    // The attachments area (synced) and the bytes of its photos and audio on this device (local only).
    this.version(4)
      .stores({
        media: 'id, dirty',
        blobs: 'id, upload',
      })
      .upgrade((tx) => tx.table('meta').delete(PULL_CURSOR))
    // Runs instead of the upgrades when the database is created from scratch.
    this.on('populate', (tx) => {
      tx.table('settings').add({ id: SETTINGS_ID, ...DEFAULT_SETTINGS, ...seedMeta })
    })
  }
}

export const db = new NoneTaskDB()
