// The one search of the page. It lives in the agents list, so reaching it also brings that list into view.
import { useEffect } from 'react'
import { isTypingTarget } from '../components/primitives.tsx'
import type { ViewStore } from './view-store.ts'

export function openSearch(viewStore: ViewStore, compact: boolean): void {
  if (compact) viewStore.set({ compactView: 'agents', selectedId: null })
  else viewStore.setPanels({ left: true })
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.af-side-find input')?.select())
}

/** `/` goes to the search from anywhere but a text field or a dialog. */
export function useSearchKey(viewStore: ViewStore, compact: boolean): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.defaultPrevented || isTypingTarget(event.target) || document.querySelector('[role=dialog]:not(.af-star)')) return
      event.preventDefault()
      openSearch(viewStore, compact)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewStore, compact])
}
