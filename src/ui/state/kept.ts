// What a person is still writing. It outlives its field, which leaves the page when they look at another tab or
// agent, and is gone when the page closes.
import { useCallback, useSyncExternalStore } from 'react'

const kept = new Map<string, unknown>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Like useState, by `key`. `empty` must be the same value every time. Setting works after the field has left, too. */
export function useKept<T>(key: string, empty: T): [T, (next: T | ((now: T) => T)) => void] {
  const read = useCallback(() => (kept.has(key) ? (kept.get(key) as T) : empty), [key, empty])
  const set = useCallback(
    (next: T | ((now: T) => T)) => {
      const value = typeof next === 'function' ? (next as (now: T) => T)(read()) : next
      if (value === empty) kept.delete(key)
      else kept.set(key, value)
      for (const listener of listeners) listener()
    },
    [key, empty, read]
  )
  return [useSyncExternalStore(subscribe, read), set]
}

/** A field's `ref`: kept text goes on where it stopped, not in front of itself. */
export function caretAtEnd(field: HTMLTextAreaElement | null): void {
  field?.setSelectionRange(field.value.length, field.value.length)
}
