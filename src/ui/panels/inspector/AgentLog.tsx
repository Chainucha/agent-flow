// The Log tab of the Inspector: state changes, tool calls and messages in one list, newest first.
import { memo, useEffect, useRef, useState } from 'react'
import { clock, EmptyState } from '../../components/primitives.tsx'
import type { LogEntry } from '../../graph/agent-log.ts'
import { MoreButton, PAGE } from '../bottom/ListParts.tsx'
import { MessageText } from '../bottom/Messages.tsx'

/** Rows at first. Each "Show more" adds a PAGE, as in the bottom panel. */
const FIRST = 60

/** `tools`: tool calls belong in this log. A saved run holds none, and a task has none of its own. */
export function AgentLog({ entries, tools }: { entries: LogEntry[]; tools: boolean }) {
  const [limit, setLimit] = useState(FIRST)
  const list = useRef<HTMLDivElement>(null)
  // "Show more" can go with its last rows: the keyboard goes on at the first new one.
  const [from, setFrom] = useState<string | null>(null)
  useEffect(() => {
    if (from) list.current?.querySelector<HTMLElement>(`[data-entry="${CSS.escape(from)}"]`)?.focus()
  }, [from])
  if (!entries.length) return <EmptyState icon="history" title="Nothing recorded yet">State changes, tool calls and messages appear here as Orca reports them.</EmptyState>
  const days = byDay(entries.slice(0, limit))
  const today = DAY.format(Date.now())
  return (
    <div className="af-agent-log" ref={list}>
      {days.map(({ day, rows }) => (
        <section key={day} aria-label={day}>
          {days.length > 1 || day !== today ? <h4 className="af-list-head">{day === today ? 'Today' : day}</h4> : null}
          <ul className="af-list">
            {rows.map((entry) => <LogRow key={entry.id} {...entry} />)}
          </ul>
        </section>
      ))}
      <MoreButton total={entries.length} limit={limit} onMore={() => setLimit(limit + PAGE)} next={() => setFrom(entries[limit].id)} />
      {tools && !entries.some((entry) => entry.id.startsWith('tool:')) ? <p className="af-list-note">No recent tool calls. Orca reports them for agents in its terminals on this computer.</p> : null}
    </div>
  )
}

/** Its props are plain values, so news from other agents does not draw it again. */
const LogRow = memo(function LogRow({ id, ts, status, text, detail, raw, message }: LogEntry) {
  // The whole text is fetched when it is unfolded, not for every message in the list.
  const [open, setOpen] = useState(false)
  const line = (
    <>
      {text}
      {detail ? <span className="af-muted"> {detail}</span> : null}
    </>
  )
  return (
    <li title={raw} data-entry={id} tabIndex={-1}>
      <span className="when">{clock(ts)}</span>
      <span className="af-dot" data-status={status} />
      {message ? (
        <details onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary>{line}</summary>
          {open ? <div className="af-agent-log-message"><MessageText message={message} /></div> : null}
        </details>
      ) : (
        <div>{line}</div>
      )}
    </li>
  )
})

const DAY = new Intl.DateTimeFormat([], { weekday: 'short', day: 'numeric', month: 'short' })

function byDay(entries: LogEntry[]): { day: string; rows: LogEntry[] }[] {
  const days: { day: string; rows: LogEntry[] }[] = []
  for (const entry of entries) {
    const day = DAY.format(entry.ts)
    const last = days.at(-1)
    if (last?.day === day) last.rows.push(entry)
    else days.push({ day, rows: [entry] })
  }
  return days
}
