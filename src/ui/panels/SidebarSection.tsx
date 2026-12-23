// A sidebar section: a header that folds it, and a list that shows its first rows.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../components/Icon.tsx'
import { NestedRows, type Nested } from '../components/NestedRows.tsx'
import { Button } from '../components/primitives.tsx'
import { useRowKeys, type RowKeys } from '../state/use-row-keys.ts'
import { sectionTitle, type SectionId } from './explorer-data.ts'

const MORE_ROWS = 20

type SectionProps = { id: SectionId; count: number; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }

export function Section({ id, count, open, onOpen, children }: SectionProps) {
  const title = sectionTitle(id)
  const element = useRef<HTMLElement>(null)
  // "Needs you" and "Waiting" leave with their last row. If the keyboard was there, it goes to the next header.
  useLayoutEffect(() => {
    const section = element.current!
    return () => {
      if (!section.contains(document.activeElement)) return
      const header = (section.nextElementSibling ?? section.previousElementSibling)?.querySelector('button')
      if (header) return header.focus()
      // It was the only one, as in a search: the group its row went to is drawn in this same update.
      requestAnimationFrame(() => document.activeElement === document.body && document.querySelector<HTMLElement>('.af-side-section > h3 button')?.focus())
    }
  }, [])
  return (
    <section className="af-side-section" id={`af-section-${id}`} aria-labelledby={`af-section-title-${id}`} ref={element}>
      <h3>
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`} aria-describedby={`af-section-count-${id}`} onClick={() => onOpen(!open)}>
          <Icon name={open ? 'down' : 'chevron'} size={12} />
          <span id={`af-section-title-${id}`}>{title}</span>
          <span className="af-side-count" id={`af-section-count-${id}`}>
            {count}
          </span>
        </button>
      </h3>
      {open ? children : null}
    </section>
  )
}

type Control = ReturnType<RowKeys['control']>
export type SideRow = { id: string; render: (control: Control) => ReactNode; /** Rows to show under it while it is open. */ under?: SideRow[] }

/** `first` rows, then twenty more at a time. A new `resetKey` starts at the first rows again. */
export function RowList({ section, rows, first = 8, resetKey = '', nested }: { section: SectionId; rows: SideRow[]; first?: number; resetKey?: string; nested?: Nested }) {
  const [page, setPage] = useState({ resetKey, limit: first })
  const limit = page.resetKey === resetKey ? page.limit : first
  const shown = rows.slice(0, limit)
  const keys = useRowKeys(
    shown.flatMap((row) => [row.id, ...(nested?.keys(row.id, row.under ?? []) ?? [])]),
    () => document.querySelector<HTMLElement>(`#af-section-${section} > h3 button`)?.focus()
  )
  const left = rows.length - limit
  return (
    <div className="af-side-list">
      <ul className="af-list" {...keys.list}>
        {shown.map((row) => (
          <li key={row.id}>
            {row.render(keys.control(row.id))}
            {nested && row.under?.length ? (
              <NestedRows id={row.id} rows={row.under} nested={nested} keys={keys}>
                {(child) => child.render(keys.control(child.id))}
              </NestedRows>
            ) : null}
          </li>
        ))}
      </ul>
      {left > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          className="af-list-more"
          onClick={() => {
            keys.focusRow(rows[limit].id)
            setPage({ resetKey, limit: limit + MORE_ROWS })
          }}
        >
          Show {Math.min(MORE_ROWS, left)} more
        </Button>
      ) : null}
      {limit > first && rows.length > first ? (
        <Button
          variant="ghost"
          size="sm"
          className="af-list-more"
          onClick={() => {
            keys.focusRow(rows[first - 1].id)
            setPage({ resetKey, limit: first })
          }}
        >
          Show fewer
        </Button>
      ) : null}
    </div>
  )
}
