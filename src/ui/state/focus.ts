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

let givingBack = false
/** True while focus returns to a card. Reaching a card by keyboard selects it, which would open the Inspector again. */
export const isGivingFocusBack = () => givingBack

/** Closes the Inspector; the keyboard goes back to the list row, or else the card, it was opened from. */
export function closeInspector(viewStore: ViewStore): void {
  const id = viewStore.get().selectedId
  viewStore.set({ selectedId: null })
  if (!id) return
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    givingBack = true
    ;(sidebarRow(id) ?? shown(`.react-flow__node[data-id="${CSS.escape(id)}"]`))?.focus({ preventScroll: true })
    givingBack = false
  })
}

const shown = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length)

/** The row of an agent or a task in the sidebar. One under "Needs you" has a number after its id: a task can have two. */
function sidebarRow(id: string): HTMLElement | undefined {
  const name = CSS.escape(id)
  return shown(`.af-side-section :is([data-row="${name}"], [data-row^="${name}#"])`)
}

/**
 * The focused row `key` left its sidebar section: the keyboard goes along to its new row. Without one (gone, or in a
 * folded section) it goes to a header, never to a neighbour: Enter there would open another agent.
 */
export function followRow(key: string, section: Element): void {
  const row = sidebarRow(key.replace(/#\d+$/, ''))
  const header = () => (section.isConnected ? section : document).querySelector<HTMLElement>('h3 button[aria-expanded]')
  const target = row ?? (section.isConnected || document.activeElement === document.body ? header() : null)
  target?.focus({ preventScroll: true })
  // Not after a mouse click: the person may be reading further down.
  if (target?.matches(':focus-visible')) target.scrollIntoView({ block: 'nearest' })
}
