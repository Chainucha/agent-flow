// Rows for the Finished list, from agents or from tasks, and the filters over them.
import type { AgentRecord, FlowState, TaskRecord } from '../../shared/model.ts'
import { matchesWords, placeAndModel, searchText } from './agent-facts.ts'
import { agentName } from './agent-name.ts'
import type { Finished, FinishedOutcome } from './finished.ts'
import { ProjectResolver } from './projects.ts'

export type FinishedItem = {
  /** The agent or task to open. */
  id: string
  name: string
  /** Kind when the logo cannot tell it, project, model. Unknown parts are left out. */
  detail: string
  /** Which AI it was, for the logo. */
  agentKind: string | null
  project: { key: string; name: string }
  /** Whose subagent it was. */
  parent: { id: string; name: string; agentKind: string | null } | null
  outcome: FinishedOutcome
  at: number
  /** Everything a person may type to find it, in lower case. */
  text: string
}

/** Newest first. */
export function agentItems(agents: Iterable<AgentRecord>, finished: ReadonlyMap<string, Finished>, state: FlowState): FinishedItem[] {
  const resolver = new ProjectResolver(state)
  const items: FinishedItem[] = []
  for (const agent of agents) {
    const info = finished.get(agent.id)
    if (info) items.push(item(agent.id, agentName(agent, state), agent, info, state, resolver, [agent.description, agent.subagentType]))
  }
  return items.sort((a, b) => b.at - a.at)
}

export function taskItems(tasks: ReadonlyMap<TaskRecord, Finished>, state: FlowState): FinishedItem[] {
  const resolver = new ProjectResolver(state)
  return [...tasks]
    .map(([task, info]) => item(task.id, task.displayName ?? task.title, task.assigneeAgentId ? state.agents[task.assigneeAgentId] : undefined, info, state, resolver, [task.title]))
    .sort((a, b) => b.at - a.at)
}

function item(id: string, name: string, agent: AgentRecord | undefined, info: Finished, state: FlowState, resolver: ProjectResolver, more: (string | null)[]): FinishedItem {
  const { project, print } = placeAndModel(agent, state, resolver)
  const parent = agent?.role === 'subagent' && agent.parentId ? state.agents[agent.parentId] : undefined
  return {
    id,
    name,
    detail: [print.kind, print.project, print.model].filter(Boolean).join(' · '),
    agentKind: agent?.agent ?? null,
    project,
    parent: parent ? { id: parent.id, name: agentName(parent, state), agentKind: parent.agent } : null,
    outcome: info.outcome,
    at: info.at,
    text: searchText(agent, state, resolver, [name, ...more])
  }
}

export type TimeFilter = 'any' | 'hour' | 'today' | '3days'
export type ResultFilter = 'any' | 'done' | 'failed' | 'other'
export type FinishedFilter = { query?: string; projectKey?: string | 'all'; time?: TimeFilter; result?: ResultFilter }

const HOUR_MS = 60 * 60 * 1000

export function filterFinished(items: FinishedItem[], { query = '', projectKey = 'all', time = 'any', result = 'any' }: FinishedFilter, now: number): FinishedItem[] {
  const since = time === 'hour' ? now - HOUR_MS : time === 'today' ? startOfDay(now) : time === '3days' ? now - 72 * HOUR_MS : -Infinity
  return items.filter(
    (row) =>
      row.at >= since &&
      (projectKey === 'all' || row.project.key === projectKey) &&
      (result === 'any' || (result === 'other' ? row.outcome === 'stopped' || row.outcome === 'ended' : row.outcome === result)) &&
      matchesWords(row.text, query)
  )
}

/** Two or more finished subagents of one parent, shown as one row that opens in place. */
export type FinishedBundle = { id: string; parent: NonNullable<FinishedItem['parent']>; at: number; items: FinishedItem[] }
export const isBundle = (row: FinishedItem | FinishedBundle): row is FinishedBundle => 'items' in row

/** Newest first; a bundle stands where its newest subagent was. */
export function bundleSubagents(items: FinishedItem[]): (FinishedItem | FinishedBundle)[] {
  const byParent = new Map<string, FinishedItem[]>()
  for (const row of items) if (row.parent) byParent.set(row.parent.id, [...(byParent.get(row.parent.id) ?? []), row])
  return items.flatMap((row): (FinishedItem | FinishedBundle)[] => {
    const siblings = row.parent ? byParent.get(row.parent.id)! : []
    if (siblings.length < 2) return [row]
    return siblings[0] === row ? [{ id: `subagents-of:${row.parent!.id}`, parent: row.parent!, at: row.at, items: siblings }] : []
  })
}

export type FinishedGroup<Row> = { title: 'Last hour' | 'Earlier today' | 'Yesterday' | 'Older'; items: Row[] }

/** Rows under the time they ended, by the person's own calendar days. Expects them newest first. */
export function groupByTime<Row extends { at: number }>(items: Row[], now: number): FinishedGroup<Row>[] {
  const today = startOfDay(now)
  const yesterday = startOfDay(today - 1)
  const groups: FinishedGroup<Row>[] = []
  for (const row of items) {
    const title = row.at > now - HOUR_MS ? 'Last hour' : row.at >= today ? 'Earlier today' : row.at >= yesterday ? 'Yesterday' : 'Older'
    const last = groups[groups.length - 1]
    if (last?.title === title) last.items.push(row)
    else groups.push({ title, items: [row] })
  }
  return groups
}

function startOfDay(ts: number): number {
  return new Date(ts).setHours(0, 0, 0, 0)
}
