// Pieces the four bottom tabs share: paging, waiting, and a filter that finds nothing.
import { Button } from '../../components/primitives.tsx'

/** Rows at first, and how many "Show more" adds. */
export const PAGE = 20

export type ListProps = {
  query: string
  onClearFilter: () => void
  /** Rows to draw now. */
  limit: number
  onMore: () => void
}

/** `next` puts focus on the first new row, so keyboard use goes on where it was. */
export function MoreButton({ total, limit, onMore, next }: { total: number; limit: number; onMore: () => void; next: () => void }) {
  if (total <= limit) return null
  return (
    <Button
      variant="ghost"
      className="af-list-more"
      onClick={() => {
        next()
        onMore()
      }}
    >
      Show {Math.min(PAGE, total - limit)} more
    </Button>
  )
}

export function NothingMatches({ query, onClearFilter }: { query: string; onClearFilter: () => void }) {
  return (
    <div className="af-empty" role="status">
      <span>{query.trim() ? `Nothing matches “${query.trim()}”.` : 'No results yet.'}</span>
      <Button onClick={onClearFilter}>{query.trim() ? 'Clear filter' : 'Show all changes'}</Button>
    </div>
  )
}

export function LoadingRows({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div className="af-list-loading" aria-busy="true">
      <span className="af-sr-only">{label}</span>
      {[62, 48, 70, 54, 66, 44].slice(0, rows).map((width) => (
        <i key={width} style={{ width: `${width}%` }} />
      ))}
    </div>
  )
}
