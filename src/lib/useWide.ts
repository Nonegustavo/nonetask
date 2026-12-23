import { useSyncExternalStore } from 'react'

/** The width from which the app has its computer's shape (Tailwind's `lg`): the menu at the left, no bottom bar. */
const WIDE = '(min-width: 64rem)'

const subscribe = (listener: () => void) => {
  const query = matchMedia(WIDE)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

/** Whether the screen has the computer's shape. */
export const useWide = (): boolean => useSyncExternalStore(subscribe, () => matchMedia(WIDE).matches)
