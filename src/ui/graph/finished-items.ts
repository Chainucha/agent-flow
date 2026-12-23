// Rows for the Finished list, from agents or from tasks, and the filters over them.
import type { AgentRecord, FlowState, TaskRecord } from '../../shared/model.ts'
import { agentName } from './agent-name.ts'
import type { Finished, FinishedOutcome } from './finished.ts'
import { ProjectResolver } from './projects.ts'
import { agentKindLabel, kindWorthPrinting, shortModel } from './status.ts'

export type FinishedItem = {
  /** The agent or task to open. */
  id: string
  name: string
  /** Kind when the logo cannot tell it, project, model. Unknown parts are left out. */
  detail: string
  /** Which AI it was, for the logo. */
  agentKind: string | null
  project: { key: string; name: string }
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
  const place = agent && !agent.worktreePath && !agent.projectId && agent.parentId ? state.agents[agent.parentId] : agent
  const project = resolver.resolve(place?.worktreePath, place?.repoRoot, place?.projectId)
  const model = shortModel(agent?.model ?? null)
  return {
    id,
    name,
    detail: [kindWorthPrinting(agent?.agent ?? null), project.path || project.source === 'rule' ? project.name : null, model].filter(Boolean).join(' · '),
    agentKind: agent?.agent ?? null,
    project: { key: project.key, name: project.name },
    outcome: info.outcome,
    at: info.at,
    text: [name, ...more, project.name, agent?.branch, agent?.model, model, agent?.account?.label, agent?.agent && agentKindLabel(agent.agent)].filter(Boolean).join('\n').toLowerCase()
  }
}

export type TimeFilter = 'any' | 'hour' | 'today' | '3days'
export type ResultFilter = 'any' | 'done' | 'failed' | 'other'
export type FinishedFilter = { query?: string; projectKey?: string | 'all'; time?: TimeFilter; result?: ResultFilter }

const HOUR_MS = 60 * 60 * 1000

/** Every word of the query must appear somewhere in the row's text. */
export function filterFinished(items: FinishedItem[], { query = '', projectKey = 'all', time = 'any', result = 'any' }: FinishedFilter, now: number): FinishedItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const since = time === 'hour' ? now - HOUR_MS : time === 'today' ? startOfDay(now) : time === '3days' ? now - 72 * HOUR_MS : -Infinity
  return items.filter(
    (row) =>
      row.at >= since &&
      (projectKey === 'all' || row.project.key === projectKey) &&
      (result === 'any' || (result === 'other' ? row.outcome === 'stopped' || row.outcome === 'ended' : row.outcome === result)) &&
      words.every((word) => row.text.includes(word))
  )
}

export type FinishedGroup = { title: 'Last hour' | 'Earlier today' | 'Yesterday' | 'Older'; items: FinishedItem[] }

/** Rows under the time they ended, by the person's own calendar days. Expects them newest first. */
export function groupByTime(items: FinishedItem[], now: number): FinishedGroup[] {
  const today = startOfDay(now)
  const yesterday = startOfDay(today - 1)
  const groups: FinishedGroup[] = []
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
