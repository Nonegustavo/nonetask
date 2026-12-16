import { useLiveQuery } from 'dexie-react-hooks'
import { isOn, reviewQueue, type JournalPage, type ReviewItem } from '../features/journal/logic'
import { useToday } from '../lib/useToday'
import { DEFAULT_SETTINGS, SETTINGS_ID, db } from './schema'
import type { Entry, Reflection, Settings } from './types'

const fallbackSettings: Settings = { id: SETTINGS_ID, ...DEFAULT_SETTINGS, updatedAt: 0, deleted: 0, dirty: 0 }

/** The settings; the defaults while they load. */
export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get(SETTINGS_ID), []) ?? fallbackSettings
}

const pageKey = (page: JournalPage) => (page.log === 'daily' ? `d:${page.date}` : `${page.log}:${page.month}`)

/** The bullets of one page (not deleted); undefined while loading. */
export function usePage(page: JournalPage): Entry[] | undefined {
  const key = pageKey(page)
  return useLiveQuery(
    async () => {
      const rows = page.log === 'daily' ? await db.entries.where('date').equals(page.date).toArray() : await db.entries.where('month').equals(page.month).toArray()
      return rows.filter((e) => isOn(e, page))
    },
    // The page is identified by its key: a new object for the same page doesn't read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )
}

/** The bullets of several pages of one log, by month (the future log, a month's calendar). */
export function useMonths(log: 'daily' | 'future', from: string, to: string): Entry[] | undefined {
  return useLiveQuery(
    async () => {
      const rows = log === 'daily' ? await db.entries.where('date').between(`${from}-01`, `${to}-31`, true, true).toArray() : await db.entries.where('month').between(from, to, true, true).toArray()
      return rows.filter((e) => e.log === log && !e.deleted)
    },
    [log, from, to],
  )
}

/**
 * The lists of several months (what was written for each month, the older future log's included),
 * from `from` to `to`; undefined while loading.
 */
export function useMonthLists(from: string, to: string): Entry[] | undefined {
  return useLiveQuery(
    async () => {
      const rows = await db.entries.where('month').between(from, to, true, true).toArray()
      return rows.filter((e) => (e.log === 'monthly' || e.log === 'future') && !e.deleted)
    },
    [from, to],
  )
}

/** What waits in the review today; undefined while loading. */
export function useReview(): ReviewItem[] | undefined {
  const today = useToday()
  return useLiveQuery(async () => reviewQueue(await db.entries.where('status').equals('open').toArray(), today), [today])
}

export const useReviewCount = (): number => useReview()?.length ?? 0

/** The review text of a day or a month. */
export function useReflection(id: string): Reflection | undefined {
  return useLiveQuery(() => db.reflections.get(id), [id])
}

/** How many bullets each day's page has, from `from` to `to` (day keys); undefined while loading. */
export function useDayCounts(from: string, to: string): Map<string, number> | undefined {
  return useLiveQuery(
    async () => {
      const rows = await db.entries.where('date').between(from, to, true, true).toArray()
      const counts = new Map<string, number>()
      for (const entry of rows) {
        if (entry.deleted || !entry.date || !isOn(entry, { log: 'daily', date: entry.date })) continue
        counts.set(entry.date, (counts.get(entry.date) ?? 0) + 1)
      }
      return counts
    },
    [from, to],
  )
}
