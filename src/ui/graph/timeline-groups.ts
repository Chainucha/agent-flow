// The timeline as a person reads it: one row per agent for each stretch of time, instead of one row
// per event. A busy day is hundreds of events from a few dozen agents.
import type { FlowEvent } from '../../shared/events.ts'
import type { AgentRecord, FlowState } from '../../shared/model.ts'
import { agentName } from './agent-name.ts'
import { eventText, nameFromSummary, wordingOf } from './event-text.ts'
import type { VisualStatus } from './types.ts'

/** One event in plain words, filed under whoever it belongs to. */
export type TimelineEntry = {
  event: FlowEvent
  text: string
  status: VisualStatus
  result: boolean
  /** Whose row it joins: the worker for its task, the parent for a subagent. */
  owner: { id: string; name: string; selectId: string | null }
  /** The task or subagent it is about, when that is not the owner. */
  about: { name: string; selectId: string } | null
  subagentId: string | null
}

export type Bucket = 'recent' | 'hour' | 'today' | 'yesterday' | 'older'

/** Newest first, the order on screen. */
export const BUCKETS: readonly Bucket[] = ['recent', 'hour', 'today', 'yesterday', 'older']

export type TimelineRow = {
  key: string
  bucket: Bucket
  owner: TimelineEntry['owner']
  /** When what `text` says happened. */
  ts: number
  text: string
  status: VisualStatus
  /** Everything behind this row, newest first. */
  entries: TimelineEntry[]
}

type Headline = Pick<TimelineRow, 'ts' | 'text' | 'status'>

const MIN = 60_000

/** Newest first by when it happened, not when Agent Flow learned about it. */
export function timelineEntries(events: readonly FlowEvent[], state: FlowState): TimelineEntry[] {
  const names = new Map<string, string>()
  const nameOf = (agent: AgentRecord): string => {
    const name = names.get(agent.id) ?? agentName(agent, state)
    names.set(agent.id, name)
    return name
  }
  return events
    .map((event): TimelineEntry => {
      const { status, result = false } = wordingOf(event)
      const owner = ownerOf(event, state, nameOf)
      const agent = state.agents[event.entityId]
      const task = state.tasks[event.entityId]
      const subagentId = agent?.role === 'subagent' || event.kind.startsWith('subagent.') ? event.entityId : null
      const about = event.entityId === owner.id ? null : task ? { name: task.displayName ?? task.title, selectId: task.id } : agent ? { name: nameOf(agent), selectId: agent.id } : null
      return { event, text: eventText(event, state), status, result, owner, about, subagentId }
    })
    .sort((a, b) => b.event.ts - a.event.ts || b.event.seq - a.event.seq)
}

function ownerOf(event: FlowEvent, state: FlowState, nameOf: (agent: AgentRecord) => string): TimelineEntry['owner'] {
  const { entityId } = event
  const target = state.agents[event.targetId ?? '']
  const task = state.tasks[entityId]
  // A retried task had another worker before, so the worker the event names comes first.
  const worker = task ? (target ?? state.agents[task.assigneeAgentId ?? '']) : undefined
  const agent = state.agents[entityId] ?? worker ?? (event.kind.startsWith('subagent.') ? target : undefined)
  if (agent) {
    const top = topParent(agent, state)
    return { id: top.id, name: nameOf(top), selectId: top.id }
  }
  if (task) return { id: task.id, name: task.displayName ?? task.title, selectId: task.id }
  const worktree = state.worktrees[entityId]
  if (worktree) return { id: worktree.id, name: worktree.name, selectId: worktree.id }
  const run = state.runs[entityId]
  if (run) return { id: run.id, name: run.objective, selectId: null }
  if (event.kind.startsWith('command.')) return { id: 'you', name: 'You', selectId: null }
  return { id: entityId, name: nameFromSummary(event), selectId: null }
}

/** The agent a person knows: subagents can start subagents of their own. */
function topParent(agent: AgentRecord, state: FlowState): AgentRecord {
  const seen = new Set<string>()
  let top = agent
  while (top.role === 'subagent' && top.parentId && state.agents[top.parentId] && !seen.has(top.id)) {
    seen.add(top.id)
    top = state.agents[top.parentId]
  }
  return top
}

/** Matches what a row and its changes show: the agent, what happened, and the task or subagent. */
export function entryMatches(entry: TimelineEntry, query: string): boolean {
  const q = query.trim().toLowerCase()
  return !q || [entry.owner.name, entry.text, entry.about?.name].some((value) => value?.toLowerCase().includes(q))
}

export function bucketOf(ts: number, now: number): Bucket {
  if (now - ts <= 5 * MIN) return 'recent'
  if (now - ts <= 60 * MIN) return 'hour'
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  if (ts >= day.getTime()) return 'today'
  day.setDate(day.getDate() - 1)
  return ts >= day.getTime() ? 'yesterday' : 'older'
}

/** `entries` must be newest first, as timelineEntries returns them. */
export function groupTimeline(entries: readonly TimelineEntry[], now: number): TimelineRow[] {
  const groups = new Map<string, { bucket: Bucket; entries: TimelineEntry[] }>()
  for (const entry of entries) {
    const bucket = bucketOf(entry.event.ts, now)
    const key = `${bucket}:${entry.owner.id}`
    const group = groups.get(key)
    if (group) group.entries.push(entry)
    else groups.set(key, { bucket, entries: [entry] })
  }
  return [...groups]
    .map(([key, group]) => ({ key, ...group, owner: group.entries[0].owner, ...headline(group.entries) }))
    .sort((a, b) => BUCKETS.indexOf(a.bucket) - BUCKETS.indexOf(b.bucket) || b.ts - a.ts)
}

/** One event on a row of its own (the Errors tab). */
export function singleRow(entry: TimelineEntry, now: number): TimelineRow {
  return { key: entry.event.id, bucket: bucketOf(entry.event.ts, now), owner: entry.owner, entries: [entry], ...headline([entry]) }
}

/** The newest thing that matters: an ending if there is one, or else the newest change. */
function headline(entries: TimelineEntry[]): Headline {
  const own = entries.filter((entry) => !entry.subagentId)
  const subagents = subagentSummary(entries.filter((entry) => entry.subagentId))
  // Anything after "Blocked" means it moved on, so that is no longer the news.
  const ending = own.find((entry, i) => entry.result && (entry.status !== 'blocked' || i === 0))
  const main = ending ?? own[0]
  if (!main) return subagents!
  if (!subagents) return { ts: main.event.ts, text: main.text, status: main.status }
  return { ts: ending ? ending.event.ts : Math.max(main.event.ts, subagents.ts), text: `${main.text} · ${subagents.text}`, status: main.status }
}

/** "6 subagents finished, 2 started": each subagent counts once, by the last thing it did. */
function subagentSummary(entries: TimelineEntry[]): Headline | null {
  if (!entries.length) return null
  const last = new Map<string, TimelineEntry>()
  for (const entry of entries) if (!last.has(entry.subagentId!)) last.set(entry.subagentId!, entry)
  const { ts } = entries[0].event
  if (last.size === 1) {
    const [only] = entries
    return { ts, text: only.about ? `${only.text}: ${only.about.name}` : only.text, status: only.status }
  }
  const statuses = [...last.values()].map((entry) => entry.status)
  const failed = statuses.filter((status) => status === 'failed').length
  const finished = statuses.filter((status) => status === 'done').length
  const counts = [[failed, 'failed'], [finished, 'finished'], [statuses.length - failed - finished, 'started']] as const
  const [first, ...rest] = counts.filter(([n]) => n > 0)
  const text = [`${first[0]} ${first[0] === 1 ? 'subagent' : 'subagents'} ${first[1]}`, ...rest.map(([n, word]) => `${n} ${word}`)].join(', ')
  return { ts, text, status: failed ? 'failed' : finished ? 'done' : 'running' }
}
