// Keyboard use of a list of rows: the list is one stop for Tab, and the arrow keys move between rows.
// Usage: spread `list` on the element around the rows, and `control(key)` on each button in a row, the
// main one first. Only the current row's buttons can be reached with Tab.
import { useCallback, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'

export type RowKeys = {
  list: {
    ref: (element: HTMLElement | null) => void
    onKeyDown: (event: KeyboardEvent) => void
    onFocus: (event: FocusEvent) => void
    onBlur: (event: FocusEvent) => void
  }
  control: (key: string) => { 'data-row': string; tabIndex: 0 | -1 }
  /** Puts focus on a row, waiting for it to be drawn first if needed (a row of the next page). */
  focusRow: (key: string) => void
}

/**
 * `keys` are the rows from top to bottom, each one unique. When the focused row goes away, focus moves
 * to the row that took its place; `onEmptied` runs when none is left (focus the list's header there).
 */
export function useRowKeys(keys: readonly string[], onEmptied?: () => void): RowKeys {
  const element = useRef<HTMLElement | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const focused = useRef<{ key: string; index: number } | null>(null)
  const wanted = useRef<string | null>(null)
  const current = active !== null && keys.includes(active) ? active : keys[0]

  const focus = (key: string) => {
    const control = [...(element.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])].find((el) => el.dataset.row === key)
    control?.focus({ preventScroll: true })
    // Unlike the scrolling focus() does, this keeps clear of sticky headers (scroll-padding).
    control?.scrollIntoView({ block: 'nearest' })
  }

  useLayoutEffect(() => {
    if (wanted.current !== null && keys.includes(wanted.current)) {
      const key = wanted.current
      wanted.current = null
      focus(key)
      return
    }
    const last = focused.current
    if (!last) return
    const index = keys.indexOf(last.key)
    if (index >= 0) {
      last.index = index
      return
    }
    focused.current = null
    if (keys.length) focus(keys[Math.min(last.index, keys.length - 1)])
    else onEmptied?.()
  })

  return {
    list: {
      ref: useCallback((el: HTMLElement | null) => void (element.current = el), []),
      onKeyDown: (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        const key = rowOf(event.target)
        const next = key === null ? null : nextRow(keys, key, event.key)
        if (next === null) return
        // Otherwise the list also scrolls by itself.
        event.preventDefault()
        event.stopPropagation()
        focus(next)
      },
      onFocus: (event) => {
        const key = rowOf(event.target)
        if (key === null) return
        focused.current = { key, index: keys.indexOf(key) }
        setActive(key)
      },
      onBlur: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focused.current = null
      }
    },
    control: (key) => ({ 'data-row': key, tabIndex: key === current ? 0 : -1 }),
    focusRow: (key) => {
      if (keys.includes(key)) focus(key)
      else wanted.current = key
    }
  }
}

function rowOf(target: EventTarget | null): string | null {
  return target instanceof Element ? (target.closest<HTMLElement>('[data-row]')?.dataset.row ?? null) : null
}

/** The row a key press leads to; null when the key does not move between rows. Stops at both ends. */
export function nextRow(keys: readonly string[], from: string, pressed: string): string | null {
  const at = keys.indexOf(from)
  if (at < 0) return null
  switch (pressed) {
    case 'ArrowDown':
      return keys[Math.min(at + 1, keys.length - 1)]
    case 'ArrowUp':
      return keys[Math.max(at - 1, 0)]
    case 'Home':
      return keys[0]
    case 'End':
      return keys[keys.length - 1]
    default:
      return null
  }
}
