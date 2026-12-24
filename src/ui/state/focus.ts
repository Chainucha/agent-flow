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

const QUESTION = 'agent-flow:show-question'

/**
 * Shows the question of the selected agent or decision, also when its Inspector is open on another tab.
 * `toAnswer`: the keyboard goes to the answer field of a decision, else to the decision itself.
 */
export function showQuestion(toAnswer: boolean): void {
  window.dispatchEvent(new Event(QUESTION))
  // After a menu has given the keyboard back to its button.
  requestAnimationFrame(() => {
    const decision = shown('.af-decision')
    ;((toAnswer && decision?.querySelector('textarea')) || decision)?.focus()
  })
}

export function onShowQuestion(listener: () => void): () => void {
  window.addEventListener(QUESTION, listener)
  return () => window.removeEventListener(QUESTION, listener)
}

/** For a button that leaves the page when it opens the Inspector: the keyboard goes on there, unless something else took it. */
export function goOnInInspector(): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) shown('.af-side.right [role=tab][data-state=active]')?.focus()
    })
  )
}

let givingBack = false
/** True while focus returns to a card. Reaching a card by keyboard selects it, which would open the Inspector again. */
export const isGivingFocusBack = () => givingBack

/** Closes the Inspector; the keyboard goes back to the list row, or else the card, it was opened from. An answered decision has neither: then the top of the list. */
export function closeInspector(viewStore: ViewStore): void {
  const id = viewStore.get().selectedId
  viewStore.set({ selectedId: null })
  if (!id) return
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    givingBack = true
    ;(sidebarRow(id) ?? shown(`.react-flow__node[data-id="${CSS.escape(id)}"]`) ?? shown('.af-side-section > h3 button'))?.focus({ preventScroll: true })
    givingBack = false
  })
}

const shown = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length)

/** The row of an agent, a task or a decision in the sidebar. */
const sidebarRow = (id: string) => shown(`.af-side-section [data-row="${CSS.escape(id)}"]`)

/**
 * The focused row `key` left its sidebar section: the keyboard goes along to its new row. Without one (gone, or in a
 * folded section) it goes to a header, never to a neighbour: Enter there would open another agent.
 */
export function followRow(key: string, section: Element): void {
  const row = sidebarRow(key)
  const header = () => (section.isConnected ? section : document).querySelector<HTMLElement>('h3 button[aria-expanded]')
  const target = row ?? (section.isConnected || document.activeElement === document.body ? header() : null)
  target?.focus({ preventScroll: true })
  // Not after a mouse click: the person may be reading further down.
  if (target?.matches(':focus-visible')) target.scrollIntoView({ block: 'nearest' })
}
