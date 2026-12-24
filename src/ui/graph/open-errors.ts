// What the Errors tab lists: the failures that were recorded as they happened, and those that still need the person
// although no record of them is left. Agent Flow keeps the newest events only, and sees no change in what had failed before it started.
import type { FlowEvent } from '../../shared/events.ts'
import type { FlowState } from '../../shared/model.ts'
import { attentionItems, type AttentionItem } from './attention.ts'
import { isError } from './event-text.ts'

/** `now`: null for a replay, where nothing needs anyone any more. */
export function errorEvents(events: readonly FlowEvent[], state: FlowState, now: number | null): FlowEvent[] {
  const recorded = events.filter(isError)
  if (now === null) return recorded
  const missing = attentionItems(state, now)
    .map((item) => asEvent(item, state))
    // An earlier attempt can have failed as well: a record from before this failure is about that one.
    .filter((event): event is FlowEvent => event !== null && !recorded.some((e) => (e.entityId === event.entityId || e.entityId === event.targetId) && e.ts >= event.ts - 1000))
  return [...recorded, ...missing]
}

function asEvent({ kind, selectId, agentId, since, title }: AttentionItem, state: FlowState): FlowEvent | null {
  const event = { seq: 0, ts: since ?? 0, source: 'cli-poll' as const }
  switch (kind) {
    case 'failed-task':
      return { ...event, id: `open:${selectId}`, kind: 'task.failed', entityId: selectId, targetId: agentId, runId: state.tasks[selectId].runId, summary: title }
    case 'failed-agent':
      return { ...event, id: `open:${selectId}`, kind: 'agent.failed', entityId: selectId, runId: state.agents[selectId].runId, summary: title }
    case 'gate': {
      const gate = state.gates[selectId.slice('gate:'.length)]
      const task = state.tasks[gate.taskId ?? '']
      return task ? { ...event, id: `open:${selectId}`, kind: 'task.blocked', entityId: task.id, runId: task.runId, summary: `Decision gate: ${gate.question ?? gate.id}` } : null
    }
    // A question from an agent at work is not an error.
    case 'blocked':
      return null
  }
}
