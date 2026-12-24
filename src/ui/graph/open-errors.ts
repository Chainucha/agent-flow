// What the Errors tab lists: the failures that were recorded as they happened, and those that still need the person
// although no record of them is left. Agent Flow keeps the newest events only, and sees no change in what had failed before it started.
import type { FlowEvent } from '../../shared/events.ts'
import type { FlowState } from '../../shared/model.ts'
import { attentionItems, type AttentionItem } from './attention.ts'
import { isError, isFailureOf } from './event-text.ts'

/** Ids of the rows made here. */
const OPEN = 'open:'
/** Orca is asked every few seconds; it can tell of the task a while after its worker. */
const TOGETHER_MS = 5 * 60_000

/** `now`: null for a replay, where nothing needs anyone any more. */
export function errorEvents(events: readonly FlowEvent[], state: FlowState, now: number | null): FlowEvent[] {
  const errors = events.filter(isError)
  const tasks = errors.filter((event) => event.kind === 'task.failed')
  // A worker that fails takes its task along: two records of one failure. The task has the reason.
  const withItsTask = (event: FlowEvent) => tasks.some((task) => task.entityId === state.agents[event.entityId]?.taskId && isFailureOf(task, event.entityId, state) && Math.abs(task.ts - event.ts) <= TOGETHER_MS)
  const recorded = errors.filter((event) => event.kind !== 'agent.failed' || !withItsTask(event))
  if (now === null) return recorded
  const missing = attentionItems(state, now).flatMap((item) => (isRecorded(item, events, state) ? [] : (asEvent(item, state) ?? [])))
  return [...recorded, ...missing]
}

/**
 * Those of `errors` that the list `before` does not show. One failure can change its row: from the worker to its task,
 * or to a row made here when its record was dropped. That is not news.
 */
export function newErrors(errors: readonly FlowEvent[], before: readonly FlowEvent[], state: FlowState): FlowEvent[] {
  const ids = new Set(before.map((event) => event.id))
  const failed = new Set(before.map((event) => whoFailed(event, state)))
  return errors.filter((event) => {
    if (ids.has(event.id) || ids.has(event.id.slice(OPEN.length))) return false
    const who = whoFailed(event, state)
    // A worker fails once: another try has another worker. An agent someone talks to can fail again.
    const once = event.id.startsWith(OPEN) || event.kind === 'task.failed' || Boolean(state.agents[who ?? '']?.taskId)
    return who === null || !once || !failed.has(who)
  })
}

/** The worker or agent a failure is about, or the task when nobody had it. */
function whoFailed({ kind, entityId, targetId }: FlowEvent, state: FlowState): string | null {
  if (kind === 'agent.failed') return entityId
  return kind === 'task.failed' ? (targetId ?? state.tasks[entityId]?.assigneeAgentId ?? entityId) : null
}

/**
 * Told by who failed, not by when: a record has the time Agent Flow saw it, a task the time Orca reports, and an
 * agent's last change can move on after it failed.
 */
function isRecorded({ kind, selectId, agentId, covers }: AttentionItem, events: readonly FlowEvent[], state: FlowState): boolean {
  // The worker process gives the event of a decision the decision's own id.
  if (kind === 'gate') return events.some((event) => event.id === selectId)
  const who = agentId ?? selectId
  const taskId = kind === 'failed-task' ? selectId : state.agents[selectId]?.taskId
  return events.some((event) => {
    if (event.kind === 'agent.failed') return event.entityId === who || covers.includes(event.entityId)
    return event.kind === 'task.failed' && event.entityId === taskId && isFailureOf(event, who, state)
  })
}

function asEvent({ kind, selectId, agentId, since, title }: AttentionItem, state: FlowState): FlowEvent | null {
  // 0: the time is not known, and the list says so.
  const event = { id: OPEN + selectId, seq: 0, ts: since ?? 0, source: 'cli-poll' as const }
  switch (kind) {
    case 'failed-task':
      return { ...event, kind: 'task.failed', entityId: selectId, targetId: agentId, runId: state.tasks[selectId].runId, summary: title }
    case 'failed-agent':
      return { ...event, kind: 'agent.failed', entityId: selectId, runId: state.agents[selectId].runId, summary: title }
    case 'gate': {
      const gate = state.gates[selectId.slice('gate:'.length)]
      const task = state.tasks[gate.taskId ?? '']
      return task ? { ...event, kind: 'task.blocked', entityId: task.id, runId: task.runId, summary: `Decision gate: ${gate.question ?? gate.id}` } : null
    }
    // A question from an agent at work is not an error.
    case 'blocked':
      return null
  }
}
