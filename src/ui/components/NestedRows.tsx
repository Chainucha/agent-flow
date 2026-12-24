// Rows that open under another row, such as the subagents of one agent: ten, then twenty more at a time.
import { useState, type ReactNode } from 'react'
import type { RowKeys } from '../state/use-row-keys.ts'

const FIRST_ROWS = 10
const MORE_ROWS = 20
const moreKey = (id: string) => `more:${id}`

/** How many rows show under each one that is open. */
export function useNested() {
  const [limits, setLimits] = useState<Readonly<Record<string, number>>>({})
  const set = (id: string, limit: number) => setLimits((all) => ({ ...all, [id]: limit }))
  const limit = (id: string) => limits[id] ?? 0
  return {
    isOpen: (id: string) => limit(id) > 0,
    toggle: (id: string) => set(id, limit(id) ? 0 : FIRST_ROWS),
    limit,
    more: (id: string) => set(id, limit(id) + MORE_ROWS),
    /** The keys to give `useRowKeys` after the key of the row itself. */
    keys: (id: string, rows: { id: string }[]) => (limit(id) ? [...rows.slice(0, limit(id)).map((row) => row.id), ...(rows.length > limit(id) ? [moreKey(id)] : [])] : [])
  }
}
export type Nested = ReturnType<typeof useNested>

export function NestedRows<T extends { id: string }>({ id, rows, nested, keys, children }: { id: string; rows: T[]; nested: Nested; keys: RowKeys; children: (row: T) => ReactNode }) {
  const limit = nested.limit(id)
  if (!limit) return null
  return (
    <ul className="af-list af-list-nested">
      {rows.slice(0, limit).map((row) => (
        <li key={row.id}>{children(row)}</li>
      ))}
      {rows.length > limit ? (
        <li>
          <button
            type="button"
            className="af-btn ghost sm af-list-more"
            {...keys.control(moreKey(id))}
            onClick={() => {
              keys.focusRow(rows[limit].id)
              nested.more(id)
            }}
          >
            Show {Math.min(MORE_ROWS, rows.length - limit)} more
          </button>
        </li>
      ) : null}
    </ul>
  )
}
