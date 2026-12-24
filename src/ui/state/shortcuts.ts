// Shortcuts of one letter, number or sign.
import { isTypingTarget } from '../components/primitives.tsx'
import type { ViewStore } from './view-store.ts'

/**
 * The key, when it was pressed alone and as a shortcut: not in a text field, and not when the person turned these off.
 * Someone who speaks to the computer, or often hits a key by accident, needs them off (WCAG 2.1.4).
 */
export function shortcutKey(event: KeyboardEvent, viewStore: ViewStore): string | null {
  const alone = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
  return alone && !event.defaultPrevented && viewStore.get().singleKeys && !isTypingTarget(event.target) ? event.key : null
}

/** A menu, a list of choices or a dialog has the keyboard. The star prompt is a dialog that leaves the page usable. */
export const keyboardTaken = () => Boolean(document.querySelector('[role=dialog]:not(.af-star), [role=menu], [role=listbox]'))
