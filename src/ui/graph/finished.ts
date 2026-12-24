// When an agent or a task counts as finished: it leaves the board and the live lists, and is looked
// up in the Finished list instead. The one rule for the canvas, the Inspector and the sidebar.
import type { AgentRecord, FlowState, RunRecord, TaskRecord } from '../../shared/model.ts'
import { lastChangeAt, RECENT_FAILURE_MS } from './attention.ts'
import { isFinished, taskStatus } from './status.ts'
import type { VisualStatus } from './types.ts'

export type FinishedOutcome = 'done' | 'failed' | 'stopped' | 'ended'
export type Finished = { at: number; outcome: FinishedOutcome }

/** Outcomes in the order they are counted, with their word and the status colour of their dot. */
export const OUTCOMES: { id: FinishedOutcome; word: string; status: VisualStatus }[] = [
  { id: 'done', word: 'done', status: 'done' },
  { id: 'failed', word: 'failed', status: 'failed' },
  { id: 'stopped', word: 'stopped', status: 'cancelled' },
  { id: 'ended', word: 'ended', status: 'unknown' }
]

/**
 * Orca reports "done" after every reply, not only when the work is over. An agent someone is talking to
 * must not leave the board between two messages, so it stays this long after its last reply.
 */
export const REPLY_PAUSE_MS = 5 * 60 * 1000
/**
 * After a worker restart nothing is live until the first scan has run, a few seconds later. A subagent
 * with no reported result waits this long, so the ones still working do not jump out and back.
 */
const LOST_SUBAGENT_MS = 60 * 1000
/**
 * A worker whose task nobody closes has ended after this long without any sign of it. Silence alone says little:
 * Orca cannot check on every worker, so this is days. The worker process never removes workers by age.
 */
const ABANDONED_MS = 3 * 24 * 60 * 60 * 1000

/**
 * Every finished agent. An agent whose helpers are still on the board stays with them. `keepId` (the
 * agent a person has open) never counts as finished, and neither do the agents above it.
 */
export function finishedAgents(state: FlowState, now: number, keepId: string | null = null): Map<string, Finished> {
  const finished = new Map<string, Finished>()
  const open: (string | null)[] = [keepId]
  for (const agent of Object.values(state.agents)) {
    const info = ended(agent, state, now)
    if (info) finished.set(agent.id, info)
    else if (agent.role !== 'lead') open.push(agent.id)
  }
  const seen = new Set<string>()
  for (const id of open) {
    let agent = id ? state.agents[id] : undefined
    while (agent && !seen.has(agent.id)) {
      seen.add(agent.id)
      finished.delete(agent.id)
      agent = agent.parentId ? state.agents[agent.parentId] : undefined
    }
  }
  return finished
}

/** The agent's own side of the rule; its helpers are looked at above. A lead follows its run. */
function ended(agent: AgentRecord, state: FlowState, now: number): Finished | null {
  if (agent.role === 'lead' || agent.live) return null
  const at = workEndedAt(agent, state)
  if (at === null) return abandoned(agent, state, now)
  const quiet = now - at
  if (agent.role === 'subagent') {
    // A subagent never comes back, and its parent deals with a failed one.
    if (agent.state === 'unknown' && quiet < LOST_SUBAGENT_MS) return null
  } else if (quiet < REPLY_PAUSE_MS || (hasFailed(agent) && quiet <= RECENT_FAILURE_MS)) return null
  if (agent.attempt !== 'over' && (agent.state === 'blocked' || agent.state === 'waiting') && now - agent.lastSeenAt <= RECENT_FAILURE_MS) return null
  return { at, outcome: agentOutcome(agent) }
}

/**
 * Null: a worker still has its task, so a short silence says nothing about it. Orca cannot check on a worker
 * started with `orchestration dispatch`, however busy it is, and calls any worker "done" after a reply.
 */
function workEndedAt(agent: AgentRecord, state: FlowState): number | null {
  const at = lastChangeAt(agent)
  const task = agent.role === 'worker' && (agent.attempt ?? 'open') === 'open' ? state.tasks[agent.taskId ?? ''] : undefined
  if (!task) return at
  const run = state.runs[task.runId]
  if (isFinished(taskStatus(task)) || run?.state === 'completed' || run?.state === 'failed') return Math.max(at, task.completedAt ?? 0)
  return null
}

function abandoned(agent: AgentRecord, state: FlowState, now: number): Finished | null {
  // A replay's clock is endless: there every silence is too long.
  if (!Number.isFinite(now)) return null
  // Not "last seen": Orca's worker list names an open worker for as long as its task is open.
  const signs = [agent.stateSince, agent.endedAt, agent.startedAt, state.tasks[agent.taskId ?? '']?.createdAt]
  const latest = () => Math.max(...signs.map((at) => at ?? 0))
  if (now - latest() < ABANDONED_MS) return null
  for (const message of state.messages) if (message.fromAgentId === agent.id || message.toAgentId === agent.id) signs.push(message.createdAt)
  for (const call of state.toolCalls) if (call.agentId === agent.id) signs.push(call.at)
  for (const helper of Object.values(state.agents)) if (helper.parentId === agent.id) signs.push(lastChangeAt(helper))
  const at = latest()
  return at > 0 && now - at >= ABANDONED_MS ? { at, outcome: 'ended' } : null
}

/** A worker that reports a failure and then ends its turn is "done" by its status events. */
const hasFailed = (agent: AgentRecord) => agent.state === 'failed' || agent.attempt === 'failed'

/** Not only "done": subagents often stop without a last line, and those are the ones that pile up. */
function agentOutcome(agent: AgentRecord): FinishedOutcome {
  if (hasFailed(agent)) return 'failed'
  if (agent.outcome === 'cancellation' || agent.outcome === 'aborted') return 'stopped'
  return agent.state === 'done' ? 'done' : 'ended'
}

/** The same for a task. A failed one waits for the person for two hours, unless its run is over. */
export function finishedTask(task: TaskRecord, run: RunRecord | undefined, now: number): Finished | null {
  const status = taskStatus(task)
  if (!isFinished(status)) return null
  const at = task.completedAt ?? run?.endedAt ?? task.createdAt ?? now
  if (status === 'failed' && run?.state === 'active' && now - at <= RECENT_FAILURE_MS) return null
  return { at, outcome: status === 'failed' ? 'failed' : status === 'cancelled' ? 'stopped' : 'done' }
}

const OLD_RUN_MS = 2 * 60 * 60 * 1000

/**
 * Runs that are over and leave the board, lead and all: Orca lists every run it ever had, and a lead never counts
 * as finished itself. One stays while an agent of it still works, or while a person has something of it open.
 */
export function oldRuns(state: FlowState, now: number, keepId: string | null = null, finished: ReadonlyMap<string, Finished> = finishedAgents(state, now, keepId)): Set<string> {
  const old = new Set<string>()
  for (const run of Object.values(state.runs)) {
    if ((run.state === 'completed' || run.state === 'failed') && run.endedAt !== null && now - run.endedAt > OLD_RUN_MS) old.add(run.id)
  }
  for (const agent of Object.values(state.agents)) if (agent.runId && agent.role !== 'lead' && !finished.has(agent.id)) old.delete(agent.runId)
  const kept = keepId ? (state.agents[keepId] ?? state.tasks[keepId])?.runId : null
  if (kept) old.delete(kept)
  return old
}

/** Two or more finished agents under one parent share a card; one alone keeps its own. */
export const FINISHED_GROUP_MIN = 2
export const FINISHED_CARD = 'finished:'

/** The Finished card of a parent. Kept from earlier versions: saved open/closed choices use it. */
export const finishedCardId = (parentNodeId: string) => `${FINISHED_CARD}${parentNodeId}`

/** "27 done · 2 failed" */
export function outcomeSummary(items: Iterable<{ outcome: FinishedOutcome }>): string {
  const counts = new Map<FinishedOutcome, number>()
  for (const { outcome } of items) counts.set(outcome, (counts.get(outcome) ?? 0) + 1)
  return OUTCOMES.filter(({ id }) => counts.has(id))
    .map(({ id, word }) => `${counts.get(id)} ${word}`)
    .join(' · ')
}
