// Finished agents (or tasks) to look things up in: newest first, by day, with filters. It is shown in
// the Inspector for one Finished card, and takes any list of items, so other places can show it too.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { STANDALONE_RETENTION_DAYS, SUBAGENT_RETENTION_DAYS } from '../../shared/retention.ts'
import { Icon } from '../components/Icon.tsx'
import { ListRow } from '../components/ListRow.tsx'
import { Button, useNow } from '../components/primitives.tsx'
import { Select } from '../components/ui/Select.tsx'
import { filterFinished, groupByTime, type FinishedItem, type ResultFilter, type TimeFilter } from '../graph/finished-items.ts'
import { OUTCOMES } from '../graph/finished.ts'
import { formatDuration } from '../graph/status.ts'

const FIRST_ROWS = 10
const MORE_ROWS = 20

type FinishedListProps = {
  /** Newest first, from `agentItems` or `taskItems`. */
  items: FinishedItem[]
  /** What the rows are, for the words around them. */
  noun?: 'agents' | 'tasks'
  onOpen: (id: string) => void
  currentId?: string | null
  /** Text to look for. With `onQuery` the list shows its own search field for it. */
  query?: string
  onQuery?: (query: string) => void
  /** One project box, or all. With `onProject` the list shows its own project filter for it. */
  projectKey?: string | 'all'
  onProject?: (key: string | 'all') => void
  /** Opens the History tab. Without it, the footer names the full board instead. */
  onHistory?: () => void
}

export function FinishedList({ items, noun = 'agents', onOpen, currentId, query = '', onQuery, projectKey = 'all', onProject, onHistory }: FinishedListProps) {
  const now = useNow(true, 60_000)
  const [time, setTime] = useState<TimeFilter>('any')
  const [result, setResult] = useState<ResultFilter>('any')
  // A changed filter starts at the first page again.
  const filterKey = [query, projectKey, time, result].join('\n')
  const [page, setPage] = useState({ filterKey, rows: FIRST_ROWS })
  const limit = page.filterKey === filterKey ? page.rows : FIRST_ROWS
  const list = useRef<HTMLDivElement>(null)
  const focusRow = useRef<number | null>(null)
  useEffect(() => {
    if (focusRow.current === null) return
    list.current?.querySelectorAll<HTMLElement>('.af-list-row')[focusRow.current]?.focus()
    focusRow.current = null
  }, [limit])

  if (!items.length) return <div className="af-section af-muted">{noun === 'tasks' ? 'No finished tasks yet.' : 'Nothing has finished yet. Agents move here when their work is over.'}</div>

  const found = filterFinished(items, { query, projectKey, time, result }, now)
  const left = found.length - limit
  const filtered = Boolean(query.trim()) || projectKey !== 'all' || time !== 'any' || result !== 'any'
  const clear = () => {
    setTime('any')
    setResult('any')
    onQuery?.('')
    onProject?.('all')
  }
  return (
    <div className="af-finished" ref={list}>
      <div className="af-section af-finished-filters">
        {onQuery ? (
          <div className="af-search">
            <Icon name="search" size={13} />
            <input className="af-input" type="search" placeholder={`Find in finished ${noun}`} aria-label={`Find in finished ${noun}`} value={query} onChange={(e) => onQuery(e.target.value)} />
          </div>
        ) : null}
        {onProject ? <Select ariaLabel="Project" value={projectKey} onChange={onProject} options={[{ value: 'all', label: 'All projects' }, ...projectOptions(items)]} /> : null}
        <Select ariaLabel="Finished when" value={time} onChange={(v) => setTime(v as TimeFilter)} options={TIMES} />
        <Select ariaLabel="Result" value={result} onChange={(v) => setResult(v as ResultFilter)} options={RESULTS} />
        <div className="af-muted af-small" role="status">
          {filtered && found.length ? `${found.length} of ${items.length} ${noun}` : ''}
        </div>
      </div>
      {found.length ? (
        groupByTime(found.slice(0, limit), now).map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h4 className="af-list-head">{group.title}</h4>
            <ul className="af-list">
              {group.items.map((row) => (
                <li key={row.id}>
                  <ListRow id={row.id} name={row.name} detail={row.detail} agentKind={row.agentKind} status={statusOf(row)} end={endText(row, now)} endTitle={endTitle(row)} current={row.id === currentId} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <div className="af-section">
          <p className="af-list-none">{query.trim() ? `No finished ${noun} match “${query.trim()}”${projectKey !== 'all' || time !== 'any' || result !== 'any' ? ' and these filters' : ''}.` : `No finished ${noun} match these filters.`}</p>
          <Button size="sm" onClick={clear}>Clear filters</Button>
        </div>
      )}
      {left > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          className="af-list-more"
          onClick={() => {
            focusRow.current = limit
            setPage({ filterKey, rows: limit + MORE_ROWS })
          }}
        >
          Show {Math.min(MORE_ROWS, left)} more
        </Button>
      ) : null}
      <Kept oldest={items[items.length - 1].at} now={now} noun={noun} onHistory={onHistory} />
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

function projectOptions(items: FinishedItem[]) {
  const names = new Map(items.map((row) => [row.project.key, row.project.name]))
  return [...names].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
}

const outcomeOf = (row: FinishedItem) => OUTCOMES.find((outcome) => outcome.id === row.outcome)!
const statusOf = (row: FinishedItem) => outcomeOf(row).status

/** "Done · 7m": the largest unit is enough here, and it matches the minute the list updates by. */
function endText(row: FinishedItem, now: number): string {
  const { word } = outcomeOf(row)
  return `${word[0].toUpperCase()}${word.slice(1)} · ${formatDuration(Math.max(now - row.at, 60_000)).split(' ')[0]}`
}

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
