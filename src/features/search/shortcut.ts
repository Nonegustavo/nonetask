import type { createHashRouter } from 'react-router'
import { searchOf } from '../journal/address'

type Router = Pick<ReturnType<typeof createHashRouter>, 'navigate'> & { state: { location: { pathname: string; search: string } } }

/** The id of the field the words are typed in, for the shortcut to go to it when the search is already open. */
export const SEARCH_FIELD = 'campo-da-busca'

/** The computer's shortcut to the search, from any screen: Ctrl+K (⌘K on a Mac). On a page the search opened, it goes back to that search. */
export function startSearchKey(router: Router): void {
  document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
    // Not the browser's own, whatever is open.
    event.preventDefault()
    if (document.querySelector('[role="dialog"]')) return
    const field = document.getElementById(SEARCH_FIELD)
    if (field instanceof HTMLInputElement) {
      field.focus()
      field.select()
      return
    }
    // What was being written is saved as its field is left.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const search = searchOf(router.state.location)
    void router.navigate(search ? `/busca?${search}` : '/busca')
  })
}
