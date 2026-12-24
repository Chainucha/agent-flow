// The Log tab of the Inspector: state changes, tool calls and messages in one list, newest first.
import { Fragment, useState } from 'react'
import { clock, EmptyState } from '../../components/primitives.tsx'
import type { LogEntry } from '../../graph/agent-log.ts'
import { MoreButton } from '../bottom/ListParts.tsx'
import { MessageText } from '../bottom/Messages.tsx'

const STEP = 60

export function AgentLog({ entries, isAgent }: { entries: LogEntry[]; isAgent: boolean }) {
  const [limit, setLimit] = useState(STEP)
  const noTools = isAgent && !entries.some((entry) => entry.key.startsWith('tool:'))
  const today = dayOf(Date.now())
  if (!entries.length) return <EmptyState icon="history" title="Nothing recorded yet">State changes, tool calls and messages appear here as Orca reports them.</EmptyState>
  const shown = entries.slice(0, limit)
  const days = [...new Set(shown.map((entry) => dayOf(entry.ts)))]
  return (
    <div className="af-agent-log">
      {days.map((day) => (
        <Fragment key={day}>
          {days.length > 1 || day !== today ? <h4 className="af-list-head">{day === today ? 'Today' : day}</h4> : null}
          <ul className="af-list">
            {shown.filter((entry) => dayOf(entry.ts) === day).map((entry) => (
              <li key={entry.key} title={entry.raw}>
                <span className="when">{clock(entry.ts)}</span>
                <span className="af-dot" data-status={entry.status} />
                {entry.message ? (
                  <details>
                    <summary><LogText entry={entry} /></summary>
                    <div className="af-agent-log-message"><MessageText message={entry.message} /></div>
                  </details>
                ) : (
                  <div><LogText entry={entry} /></div>
                )}
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      <MoreButton total={entries.length} limit={limit} onMore={() => setLimit(limit + STEP)} next={() => undefined} />
      {noTools ? <p className="af-list-note">No tool calls: Orca reports them only for agents in its terminals on this computer.</p> : null}
    </div>
  )
}

function LogText({ entry }: { entry: LogEntry }) {
  return (
    <>
      {entry.text}
      {entry.detail ? <span className="af-muted"> {entry.detail}</span> : null}
    </>
  )
}

const dayOf = (ts: number) => new Date(ts).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
