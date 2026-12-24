// Shortcuts of one letter, number or sign.
import { useSyncExternalStore } from 'react'
import { isTypingTarget } from '../components/primitives.tsx'

const SAVED = 'agent-flow:single-keys'
/** For a host that blocks storage: the choice then holds until the page closes. */
let chosen = true
const listeners = new Set<() => void>()

/** Kept for the person, not in the view: a canvas file is shared with others. */
function singleKeys(): boolean {
  try {
    const saved = localStorage.getItem(SAVED)
    return saved === null ? chosen : saved === 'on'
  } catch {
    return chosen
  }
}

export function setSingleKeys(on: boolean): void {
  chosen = on
  try {
    localStorage.setItem(SAVED, on ? 'on' : 'off')
  } catch {
    // `chosen` has it
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  // Changed in another panel or tab.
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export const useSingleKeys = (): boolean => useSyncExternalStore(subscribe, singleKeys)

/** Names a key in a tooltip, " (n)", as long as it works. */
export function useKeyHint(): (key: string) => string {
  const on = useSingleKeys()
  return (key) => (on ? ` (${key})` : '')
}

/**
 * The key, when it was pressed alone and as a shortcut: not in a text field, not under a menu or a dialog, and not when
 * the person turned these off. Someone who speaks to the computer, or often hits a key by accident, needs that (WCAG 2.1.4).
 */
export function shortcutKey(event: KeyboardEvent): string | null {
  const alone = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
  return alone && !event.defaultPrevented && singleKeys() && !isTypingTarget(event.target) && !keyboardTaken() ? event.key : null
}

/** A menu, a list of choices or a dialog has the keyboard. The star prompt is a dialog that leaves the page usable. */
const keyboardTaken = () => Boolean(document.querySelector('[role=dialog]:not(.af-star), [role=menu], [role=listbox]'))
