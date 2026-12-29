import { useLiveQuery } from 'dexie-react-hooks'
import { isOn, pageKey, reviewQueue, type JournalPage, type ReviewItem } from '../features/journal/logic'
import { readDaysAhead } from '../features/journal/store'
import { shiftDay } from '../lib/dates'
import { useToday } from '../lib/useToday'
import { pageRows } from './pages'
import { DEFAULT_SETTINGS, SETTINGS_ID, db } from './schema'
import type { Entry, Reflection, Settings } from './types'

const fallbackSettings: Settings = { id: SETTINGS_ID, ...DEFAULT_SETTINGS, updatedAt: 0, deleted: 0, dirty: 0 }

/**
 * The settings, or undefined while they are read: for what draws itself by them (folded or open) to wait for them,
 * instead of coming in by the defaults and changing its mind a moment later.
 */
export const useSettingsOnceRead = (): Settings | undefined => useLiveQuery(async () => (await db.settings.get(SETTINGS_ID)) ?? fallbackSettings, [])

/** The settings; the defaults while they load. */
export const useSettings = (): Settings => useSettingsOnceRead() ?? fallbackSettings

/** The bullets of one page (not deleted); undefined while loading. `coming`: on a day's page, with the repeating ones still to be written there. */
export function usePage(page: JournalPage, coming = false): Entry[] | undefined {
  const key = pageKey(page)
  return useLiveQuery(
    async () => {
      if (coming && page.log === 'daily') return readDaysAhead(shiftDay(page.date, -1), page.date)
      return (await pageRows(page)).filter((e) => isOn(e, page))
    },
    // The page is identified by its key: a new object for the same page doesn't read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, coming],
  )
}

/** The bullets of the days after `today`, up to `last`, with the repeating ones still to be written; undefined while loading. */
export const useDaysAhead = (today: string, last: string): Entry[] | undefined => useLiveQuery(() => readDaysAhead(today, last), [today, last])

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

/**
 * How many bullets each day's page has, from `from` to `to` (day keys), the repeating ones still to be
 * written on the days ahead included; undefined while loading.
 */
export function useDayCounts(from: string, to: string): Map<string, number> | undefined {
  const today = useToday()
  return useLiveQuery(
    async () => {
      const past = to < today ? to : today
      const rows = from > past ? [] : await db.entries.where('date').between(from, past, true, true).toArray()
      if (to > today) rows.push(...(await readDaysAhead(from > today ? shiftDay(from, -1) : today, to)))
      const counts = new Map<string, number>()
      for (const entry of rows) {
        if (entry.deleted || entry.offCalendar || !entry.date || !isOn(entry, { log: 'daily', date: entry.date })) continue
        counts.set(entry.date, (counts.get(entry.date) ?? 0) + 1)
      }
      return counts
    },
    [from, to, today],
  )
}
