// Finished agents (or tasks) to look things up in: newest first, by day, with filters. The Inspector
// shows it for one Finished card, the sidebar for the whole board.
import { useState, type ReactNode } from 'react'
import { STANDALONE_RETENTION_DAYS, SUBAGENT_RETENTION_DAYS } from '../../shared/retention.ts'
import { Icon } from '../components/Icon.tsx'
import { ListRow } from '../components/ListRow.tsx'
import { NestedRows, useNested } from '../components/NestedRows.tsx'
import { Button, useNow } from '../components/primitives.tsx'
import { Select } from '../components/ui/Select.tsx'
import { bundleSubagents, filterFinished, groupByTime, isBundle, type FinishedBundle, type FinishedItem, type ResultFilter, type TimeFilter } from '../graph/finished-items.ts'
import { OUTCOMES, outcomeSummary } from '../graph/finished.ts'
import { roughDuration } from '../graph/status.ts'
import { useRowKeys } from '../state/use-row-keys.ts'

const FIRST_ROWS = 10
const MORE_ROWS = 20

type FinishedListProps = {
  /** Newest first, from `agentItems` or `taskItems`. */
  items: FinishedItem[]
  /** What the rows are, for the words around them. */
  noun?: 'agents' | 'tasks'
  onOpen: (id: string) => void
  currentId?: string | null
  /** Text to look for. */
  query: string
  onQuery: (query: string) => void
  /** Shows a search field for the query here. */
  searchable?: boolean
  /** Puts the subagents of one parent in one row. While something is filtered, each row names its parent instead. */
  bundle?: boolean
  /** Opens the History tab. Without it, the footer names the full board instead. */
  onHistory?: () => void
}

export function FinishedList({ items, noun = 'agents', onOpen, currentId, query, onQuery, searchable, bundle, onHistory }: FinishedListProps) {
  const now = useNow(true, 60_000)
  const [time, setTime] = useState<TimeFilter>('any')
  const [result, setResult] = useState<ResultFilter>('any')
  // A changed filter starts at the first page again.
  const filterKey = [query, time, result].join('\n')
  const [page, setPage] = useState({ filterKey, rows: FIRST_ROWS })
  const limit = page.filterKey === filterKey ? page.rows : FIRST_ROWS
  const nested = useNested()
  const found = filterFinished(items, { query, time, result }, now)
  const filtered = Boolean(query.trim()) || time !== 'any' || result !== 'any'
  const rows = bundle && !filtered ? bundleSubagents(found) : found
  const shown = rows.slice(0, limit)
  const keys = useRowKeys(shown.flatMap((row) => [row.id, ...(isBundle(row) ? nested.keys(row.id, row.items) : [])]))

  if (!items.length && !filtered) return <div className="af-side-note">{noun === 'tasks' ? 'No finished tasks yet.' : 'Nothing has finished yet. Agents move here when their work is over.'}</div>

  const left = rows.length - limit
  const clear = () => {
    setTime('any')
    setResult('any')
    onQuery('')
  }
  const single = (row: FinishedItem) => {
    const parent = bundle && filtered && row.parent ? `of ${row.parent.name}` : null
    return (
      <ListRow
        control={keys.control(row.id)}
        name={row.name}
        detail={parent ?? row.detail}
        detailTitle={[parent, row.detail].filter(Boolean).join(' · ')}
        agentKind={row.agentKind}
        status={outcomeOf(row).status}
        end={`${outcomeWord(row)} · ${roughDuration(now - row.at).text}`}
        endTitle={endTitle(row)}
        spoken={[parent, outcomeWord(row), row.detail.replaceAll(' · ', ', '), `${roughDuration(now - row.at).spoken} ago`]}
        current={row.id === currentId}
        onOpen={() => onOpen(row.id)}
      />
    )
  }
  const bundled = (row: FinishedBundle) => {
    const open = nested.isOpen(row.id)
    const name = `${row.items.length} subagents of ${row.parent.name}`
    return (
      <>
        <button type="button" className="af-list-row af-list-bundle" {...keys.control(row.id)} aria-expanded={open} aria-label={`${name}, ${outcomeSummary(row.items).replaceAll(' · ', ', ')}`} onClick={() => nested.toggle(row.id)}>
          <span className="af-list-logo">
            <Icon name="users" size={16} />
          </span>
          <span className="af-list-name" title={name}>
            {row.items.length} subagents
          </span>
          <span className="af-list-detail" title={row.parent.name}>
            of {row.parent.name}
          </span>
          <span className="af-list-end">{roughDuration(now - row.at).text}</span>
          <Icon name={open ? 'down' : 'chevron'} size={14} />
        </button>
        <NestedRows id={row.id} rows={row.items} nested={nested} keys={keys}>
          {single}
        </NestedRows>
      </>
    )
  }
  return (
    <div className="af-finished">
      <div className="af-section af-finished-filters">
        {searchable ? (
          <div className="af-search">
            <Icon name="search" size={13} />
            <input className="af-input" type="search" placeholder={`Find in finished ${noun}`} aria-label={`Find in finished ${noun}`} value={query} onChange={(e) => onQuery(e.target.value)} />
          </div>
        ) : null}
        <Select ariaLabel="Finished when" value={time} onChange={(v) => setTime(v as TimeFilter)} options={TIMES} />
        <Select ariaLabel="Result" value={result} onChange={(v) => setResult(v as ResultFilter)} options={RESULTS} />
        <div className="af-muted af-small" role="status">
          {filtered && found.length && found.length < items.length ? `${found.length} of ${items.length} ${noun}` : ''}
        </div>
      </div>
      {found.length ? (
        <div {...keys.list}>
          {groupByTime(shown, now).map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h4 className="af-list-head">{group.title}</h4>
              <ul className="af-list">
                {group.items.map((row) => (
                  <li key={row.id}>{isBundle(row) ? bundled(row) : single(row)}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="af-section">
          <p className="af-list-none">{query.trim() ? `No finished ${noun} match “${query.trim()}”${time !== 'any' || result !== 'any' ? ' and these filters' : ''}.` : `No finished ${noun} match these filters.`}</p>
          <Button size="sm" onClick={clear}>Clear filters</Button>
        </div>
      )}
      {left > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          className="af-list-more"
          onClick={() => {
            keys.focusRow(rows[limit].id)
            setPage({ filterKey, rows: limit + MORE_ROWS })
          }}
        >
          Show {Math.min(MORE_ROWS, left)} more
        </Button>
      ) : null}
      {items.length ? <Kept oldest={items[items.length - 1].at} now={now} noun={noun} onHistory={onHistory} /> : null}
    </div>
  )
}

/** How far back the list goes, so a missing agent is no mystery. */
function Kept({ oldest, now, noun, onHistory }: { oldest: number; now: number; noun: 'agents' | 'tasks'; onHistory?: () => void }) {
  const history: ReactNode = onHistory ? (
    <>
      Runs stay in{' '}
      <button type="button" className="af-link" onClick={onHistory}>
        History
      </button>
      .
    </>
  ) : (
    'Runs stay in History on the full board.'
  )
  return (
    <p className="af-finished-kept">
      Goes back to {dayAndTime(oldest, now)}. {noun === 'agents' ? `Subagents are kept ${days(SUBAGENT_RETENTION_DAYS)}, other agents ${days(STANDALONE_RETENTION_DAYS)}. ` : ''}
      {history}
    </p>
  )
}

const TIMES: { value: TimeFilter; label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'hour', label: 'Last hour' },
  { value: 'today', label: 'Today' },
  { value: '3days', label: 'Last 3 days' }
]

const RESULTS: { value: ResultFilter; label: string }[] = [
  { value: 'any', label: 'Any result' },
  { value: 'done', label: 'Done' },
  { value: 'failed', label: 'Failed' },
  { value: 'other', label: 'Stopped or ended' }
]

const outcomeOf = (row: FinishedItem) => OUTCOMES.find((outcome) => outcome.id === row.outcome)!
const outcomeWord = (row: FinishedItem) => outcomeOf(row).word.replace(/^./, (c) => c.toUpperCase())

function endTitle(row: FinishedItem): string {
  const when = new Date(row.at).toLocaleString()
  return row.outcome === 'ended' ? `It stopped without reporting a result, ${when}` : when
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

function dayAndTime(ts: number, now: number): string {
  const time = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (new Date(ts).toDateString() === new Date(now).toDateString()) return `today, ${time}`
  return `${new Date(ts).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`
}
