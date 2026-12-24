// Dialogs here open without a Radix trigger, so Radix cannot send focus back when they close.
import { useState } from 'react'

/** For `onCloseAutoFocus` of a dialog: puts focus back on what opened it. */
export function useReturnFocus(): (event: Event) => void {
  const [opener] = useState(currentOpener)
  return (event) => {
    event.preventDefault()
    opener?.focus({ preventScroll: true })
  }
}

/** What had focus when the dialog opened; for a menu entry, the button of its menu. */
function currentOpener(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null
  const menu = active?.closest('[role=menu]')
  return menu ? document.getElementById(menu.getAttribute('aria-labelledby') ?? '') : active
}
