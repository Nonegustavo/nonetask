import { useCallback } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { searchOf, withSearch } from '../journal/address'

/** The way back to the search, for a page it opened (the `back` of its Page); none on a page reached any other way. */
export function useSearchBack(): { to: string; label: string } | undefined {
  const [params] = useSearchParams()
  const search = params.get('busca')
  return search ? { to: `/busca?${search}`, label: 'Busca' } : undefined
}

/** Puts in an address the search this screen belongs to, for the page opened there to have the way back to it too. */
export function useWithSearch(): (address: string) => string {
  const { pathname, search } = useLocation()
  const own = searchOf({ pathname, search })
  return useCallback((address) => withSearch(address, own), [own])
}

/** The bullet the search opened the page at (or its reflection), and how to let go of it. */
export function useAskedLine(): { line: string | undefined; letGo: () => void } {
  const [params, setParams] = useSearchParams()
  const letGo = useCallback(
    () =>
      setParams(
        (now) => {
          const params = new URLSearchParams(now)
          params.delete('linha')
          return params
        },
        { replace: true },
      ),
    [setParams],
  )
  return { line: params.get('linha') ?? undefined, letGo }
}
