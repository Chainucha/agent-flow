// What the Errors tab lists: the failures that were recorded as they happened, and those that still need the person
// although no record of them is left. Agent Flow keeps the newest events only, and sees no change in what had failed before it started.
import type { FlowEvent } from '../../shared/events.ts'
import type { FlowState } from '../../shared/model.ts'
import { attentionItems, type AttentionItem } from './attention.ts'
import { isError } from './event-text.ts'

/** Ids of the rows made here. */
const OPEN = 'open:'
const FAILURES: readonly FlowEvent['kind'][] = ['task.failed', 'agent.failed']
/** Orca is asked every few seconds; it can tell of the task a while after its worker. */
const TOGETHER_MS = 5 * 60_000
/** What a new attempt starts with. A failure from before it is another failure. */
const NEW_ATTEMPT: readonly FlowEvent['kind'][] = ['task.assigned', 'task.started', 'task.retried', 'agent.created', 'agent.started']

/** `now`: null for a replay, where nothing needs anyone any more. */
export function errorEvents(events: readonly FlowEvent[], state: FlowState, now: number | null): FlowEvent[] {
  const errors = events.filter(isError)
  const tasks = errors.filter((event) => event.kind === 'task.failed')
  // A worker that fails takes its task along: two records of one failure. The task has the reason.
  const recorded = errors.filter((event) => event.kind !== 'agent.failed' || !tasks.some((failed) => failed.entityId === state.agents[event.entityId]?.taskId && Math.abs(failed.ts - event.ts) <= TOGETHER_MS))
  if (now === null) return recorded
  const missing = attentionItems(state, now).flatMap((item) => (isRecorded(item, events, state) ? [] : (asEvent(item, state) ?? [])))
  return [...recorded, ...missing]
}

/** Those of `errors` that the list `before` does not show. A failure whose record was dropped comes back as a row made here: that is not news. */
export function newErrors(errors: readonly FlowEvent[], before: readonly FlowEvent[]): FlowEvent[] {
  const ids = new Set(before.map((event) => event.id))
  const about = new Set(before.map((event) => event.entityId))
  return errors.filter((event) => !ids.has(event.id) && !(event.id.startsWith(OPEN) && about.has(event.entityId)))
}

/**
 * Times do not tell whether a failure was recorded: the record has the time Agent Flow saw it, the task the time Orca
 * reports, and an agent's last change can move on after it failed. The order of the events does.
 */
function isRecorded({ kind, selectId, covers }: AttentionItem, events: readonly FlowEvent[], state: FlowState): boolean {
  // The worker gives the event of a decision the decision's own id.
  if (kind === 'gate') return events.some((event) => event.id === selectId)
  const ids = new Set([selectId, ...covers, state.agents[selectId]?.taskId])
  const last = events.filter((event) => ids.has(event.entityId) && (FAILURES.includes(event.kind) || NEW_ATTEMPT.includes(event.kind))).sort((a, b) => a.ts - b.ts || a.seq - b.seq).at(-1)
  return last !== undefined && FAILURES.includes(last.kind)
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
