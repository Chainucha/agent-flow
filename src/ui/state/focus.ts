// Asks the canvas to center a node (from the toolbar, explorer…) without coupling to React Flow.
import type { ViewStore } from './view-store.ts'

const EVENT = 'agent-flow:focus-node'

export function requestFocus(nodeId: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail: nodeId }))
}

export function onFocusRequest(listener: (nodeId: string) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail)
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}

/** Closes the Inspector; the keyboard goes back to the list row, or else the card, it was opened from. */
export function closeInspector(viewStore: ViewStore): void {
  const id = viewStore.get().selectedId
  viewStore.set({ selectedId: null })
  if (!id) return
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    const name = CSS.escape(id)
    // An item under "Needs you" has a number after its id: one task can have two.
    const from = document.querySelector<HTMLElement>(`.af-side-section :is([data-row="${name}"], [data-row^="${name}#"])`) ?? document.querySelector<HTMLElement>(`.react-flow__node[data-id="${name}"]`)
    from?.focus({ preventScroll: true })
  })
}
