// Timeline and Errors: what each agent did, in plain words, with the single changes one click away.
import { Fragment, useMemo } from 'react'
import { Icon } from '../../components/Icon.tsx'
import { EmptyState } from '../../components/primitives.tsx'
import { bucketOf, entryMatches, groupTimeline, singleRow, timelineEntries, type Bucket, type TimelineEntry, type TimelineRow } from '../../graph/timeline-groups.ts'
import { useApp, useViewState } from '../../state/app-context.tsx'
import type { ClientView } from '../../state/flow-client.ts'
import { useRowKeys, type RowKeys } from '../../state/use-row-keys.ts'
import { MoreButton, NothingMatches, PAGE, type ListProps } from './ListParts.tsx'

type ErrorsProps = ListProps & {
  flow: Pick<ClientView, 'events' | 'state'>
  /** The moment `flow` is from. */
  now: number
}

type TimelineProps = ErrorsProps & {
  /** That moment is past: the list stands still while the person reads it. */
  held: boolean
  resultsOnly: boolean
  /** Rows showing their single changes, and how many of them. */
  opened: Readonly<Record<string, number>>
  onOpen: (key: string, shown: number) => void
}

export function Timeline({ flow, now, held, query, onClearFilter, resultsOnly, limit, onMore, opened, onOpen }: TimelineProps) {
  const { events, state } = flow
  const entries = useMemo(() => timelineEntries(events, state), [events, state])
  const rows = useMemo(() => groupTimeline(entries.filter((entry) => (!resultsOnly || entry.result) && entryMatches(entry, query)), now), [entries, resultsOnly, query, now])
  const shown = rows.slice(0, limit)
  const keys = useRowKeys(shown.flatMap((row) => [row.key, ...openChanges(row, opened).map((entry) => changeKey(row, entry)), ...(hasMoreChanges(row, opened) ? [moreKey(row)] : [])]))
  if (!entries.length) return <EmptyState icon="history" title="No events yet">Status changes, task updates, handoffs and subagent spawns appear here as Orca reports them.</EmptyState>
  if (!rows.length) return <NothingMatches query={query} onClearFilter={onClearFilter} />
  return (
    <>
      <div {...keys.list}>
        {[...new Set(shown.map((row) => row.bucket))].map((bucket) => (
          <Fragment key={bucket}>
            <h4 className="af-list-head">{bucketLabel(bucket, held ? now : null)}</h4>
            <ul className="af-list">
              {shown.filter((row) => row.bucket === bucket).map((row) => (
                <EventRow key={row.key} row={row} time={timeIn(bucket, row.ts)} keys={keys} changes={{ opened, onOpen }} />
              ))}
            </ul>
          </Fragment>
        ))}
      </div>
      <MoreButton total={rows.length} limit={limit} onMore={onMore} next={() => keys.focusRow(rows[limit].key)} />
    </>
  )
}

/** `flow.events`: failures only. */
export function Errors({ flow, now, query, onClearFilter, limit, onMore }: ErrorsProps) {
  const { events, state } = flow
  const entries = useMemo(() => timelineEntries(events, state), [events, state])
  const rows = useMemo(() => entries.filter((entry) => entryMatches(entry, query)).map((entry) => singleRow(entry, now)), [entries, query, now])
  const shown = rows.slice(0, limit)
  const keys = useRowKeys(shown.map((row) => row.key))
  if (!entries.length) return <EmptyState icon="check" title="No failures">Failed agents and tasks appear here, and tasks that wait for a decision.</EmptyState>
  if (!rows.length) return <NothingMatches query={query} onClearFilter={onClearFilter} />
  return (
    <>
      <ul className="af-list dated" {...keys.list}>
        {shown.map((row) => (
          <EventRow key={row.key} row={row} time={dayAndTime(row.ts, now)} keys={keys} />
        ))}
      </ul>
      <MoreButton total={rows.length} limit={limit} onMore={onMore} next={() => keys.focusRow(rows[limit].key)} />
    </>
  )
}

function EventRow({ row, time, keys, changes }: { row: TimelineRow; time: string; keys: RowKeys; changes?: Pick<TimelineProps, 'opened' | 'onOpen'> }) {
  const { viewStore } = useApp()
  const { selectedId } = useViewState()
  const { key, owner, entries } = row
  const shown = changes?.opened[key] ?? 0
  const toggle = changes ? () => changes.onOpen(key, shown ? 0 : PAGE) : undefined
  // A run, or an agent Orca no longer reports, has nothing to select: its row opens the changes.
  const select = (id: string | null) => (id ? () => viewStore.set({ selectedId: id }) : toggle)
  const current = (owner.selectId !== null && owner.selectId === selectedId) || undefined
  const changesId = `af-changes-${key}`
  return (
    <li>
      <div className="af-event-row" data-current={current}>
        <button type="button" className="af-list-main" {...keys.control(key)} aria-current={current} onClick={select(owner.selectId)} title={tooltip(owner.name, entries[0])}>
          <span className="when">{time}</span>
          <span className="af-dot" data-status={row.status} />
          <span className="who">{owner.name}</span>
          <span className="what">{row.text}</span>
        </button>
        {toggle && entries.length > 1 ? (
          <button type="button" className="af-list-toggle" {...keys.control(key)} aria-expanded={shown > 0} aria-controls={shown ? changesId : undefined} aria-label={`${entries.length} changes, ${owner.name}`} onClick={toggle}>
            {entries.length} changes <Icon name="chevron" size={12} />
          </button>
        ) : null}
      </div>
      {changes && shown ? (
        <ul className="af-list-changes" id={changesId}>
          {openChanges(row, changes.opened).map((entry) => (
            <li key={entry.event.id}>
              <button type="button" {...keys.control(changeKey(row, entry))} onClick={select(entry.about?.selectId ?? owner.selectId)} title={tooltip(owner.name, entry)}>
                <span className="when">{timeIn(row.bucket, entry.event.ts)}</span>
                <span className="what">{entry.text}</span>
                {entry.about ? <span className="about">{entry.about.name}</span> : null}
              </button>
            </li>
          ))}
          {hasMoreChanges(row, changes.opened) ? (
            <li>
              <button
                type="button"
                {...keys.control(moreKey(row))}
                onClick={() => {
                  keys.focusRow(changeKey(row, entries[shown]))
                  changes.onOpen(key, shown + PAGE)
                }}
              >
                Show {Math.min(PAGE, entries.length - shown)} more changes
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </li>
  )
}

type Opened = TimelineProps['opened']
const openChanges = (row: TimelineRow, opened: Opened): TimelineEntry[] => row.entries.slice(0, opened[row.key] ?? 0)
const hasMoreChanges = (row: TimelineRow, opened: Opened): boolean => Boolean(opened[row.key]) && opened[row.key] < row.entries.length
const changeKey = (row: TimelineRow, entry: TimelineEntry): string => `${row.key}/${entry.event.id}`
const moreKey = (row: TimelineRow): string => `${row.key}/more`

/** The full name, and the raw facts behind the plain words. */
function tooltip(name: string, { event }: TimelineEntry): string {
  return `${name}\n${event.ts ? new Date(event.ts).toLocaleString() : 'Orca did not report when'}\n${event.summary}\n${event.kind}, from ${event.source}`
}

const BUCKET_LABEL: Record<Bucket, string> = { recent: 'Last 5 minutes', hour: 'Last hour', today: 'Earlier today', yesterday: 'Yesterday', older: 'Older' }

function bucketLabel(bucket: Bucket, before: number | null): string {
  return before !== null && (bucket === 'recent' || bucket === 'hour') ? `${BUCKET_LABEL[bucket]} before ${hourMinute(before)}` : BUCKET_LABEL[bucket]
}

function hourMinute(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** The heading above the row already says which day, except under "Older". */
function timeIn(bucket: Bucket, ts: number): string {
  return bucket === 'older' ? new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' }) : hourMinute(ts)
}

/** For a list without headings: a time alone would hide that a failure is from yesterday. */
function dayAndTime(ts: number, now: number): string {
  if (!ts) return 'No time'
  if (new Date(ts).toDateString() === new Date(now).toDateString()) return hourMinute(ts)
  return `${bucketOf(ts, now) === 'older' ? timeIn('older', ts) : BUCKET_LABEL.yesterday}, ${hourMinute(ts)}`
}
