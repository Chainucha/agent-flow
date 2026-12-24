// Plain words for timeline events and messages. The raw kinds ("agent.status_changed") stay in
// tooltips and exported files.
import type { FlowEvent, FlowEventKind } from '../../shared/events.ts'
import type { FlowState } from '../../shared/model.ts'
import type { VisualStatus } from './types.ts'

type Wording = {
  text: string
  /** Colours the dot; the words always say the same thing. */
  status: VisualStatus
  /** An outcome worth keeping under "Results only": finished, failed, blocked. */
  result?: true
  /** Listed on the Errors tab. */
  error?: true
}

/** Every kind needs words: a new FlowEventKind fails the type check until it has a line here. */
const WORDING: Record<FlowEventKind, Wording> = {
  'agent.created': { text: 'Started', status: 'running' },
  'agent.started': { text: 'Started', status: 'running' },
  'agent.status_changed': { text: 'Changed state', status: 'ready' },
  'agent.completed': { text: 'Finished', status: 'done', result: true },
  'agent.failed': { text: 'Failed', status: 'failed', result: true, error: true },
  'subagent.spawned': { text: 'Subagent started', status: 'running' },
  'subagent.completed': { text: 'Subagent finished', status: 'done', result: true },
  'task.created': { text: 'Task added', status: 'ready' },
  'task.assigned': { text: 'Task assigned', status: 'ready' },
  'task.started': { text: 'Task started', status: 'running' },
  'task.updated': { text: 'Task changed', status: 'ready' },
  'task.completed': { text: 'Finished', status: 'done', result: true },
  'task.failed': { text: 'Failed', status: 'failed', result: true, error: true },
  'task.blocked': { text: 'Task blocked', status: 'blocked', result: true, error: true },
  'task.retried': { text: 'Trying again', status: 'running' },
  'review.started': { text: 'Review started', status: 'review' },
  'review.completed': { text: 'Review finished', status: 'done', result: true },
  'test.started': { text: 'Tests started', status: 'review' },
  'test.completed': { text: 'Tests finished', status: 'done', result: true },
  'worktree.created': { text: 'Worktree added', status: 'ready' },
  'worktree.updated': { text: 'Worktree changed', status: 'ready' },
  'worktree.removed': { text: 'Worktree removed', status: 'ready' },
  'message.sent': { text: 'Message sent', status: 'ready' },
  'tool.called': { text: 'Used a tool', status: 'ready' },
  'orchestration.started': { text: 'Run started', status: 'running' },
  'orchestration.completed': { text: 'Run finished', status: 'done', result: true },
  'command.executed': { text: 'Your action worked', status: 'ready' },
  'command.failed': { text: 'Your action failed', status: 'failed', result: true, error: true }
}

const STATE_WORDING: Record<string, Wording> = {
  working: { text: 'Working', status: 'running' },
  waiting: { text: 'Waiting for input', status: 'waiting' },
  blocked: { text: 'Blocked', status: 'blocked', result: true },
  idle: { text: 'Idle', status: 'idle' },
  done: { text: 'Finished', status: 'done', result: true },
  failed: { text: 'Failed', status: 'failed', result: true }
}

/** "Fix login: working → blocked (failure)" ends with the new state; "Fix login: blocked" does too. */
const NEW_STATE = /:\s*(?:[\w ]+→\s*)?(\w+)(?:\s*\([^)]*\))?\s*$/

export function wordingOf(event: FlowEvent): Wording {
  const words = WORDING[event.kind]
  switch (event.kind) {
    case 'agent.status_changed':
      return STATE_WORDING[NEW_STATE.exec(event.summary)?.[1].toLowerCase() ?? ''] ?? words
    // One kind covers both endings; the summary says which it was.
    case 'subagent.completed':
      return / failed$/.test(event.summary) ? { text: 'Subagent failed', status: 'failed', result: true } : words
    case 'orchestration.completed':
      return event.summary.startsWith('Run failed') ? { text: 'Run failed', status: 'failed', result: true } : words
    case 'tool.called':
      return event.summary ? { ...words, text: `Used ${event.summary}` } : words
    default:
      return words
  }
}

/** What happened, in plain words, with the reason when Orca gave one: "Failed: 3 tests still fail". */
export function eventText(event: FlowEvent, state: FlowState): string {
  const { text } = wordingOf(event)
  const why = reason(event, state)
  return why ? `${text}: ${why}` : text
}

export function isError(event: FlowEvent): boolean {
  return wordingOf(event).error === true
}

/** Whether a task's failure is that of this worker, and not of an earlier or a later one. */
export function isFailureOf({ targetId, ts }: FlowEvent, workerId: string, { agents }: Pick<FlowState, 'agents'>): boolean {
  if (targetId === workerId) return true
  const startedAt = agents[workerId]?.startedAt ?? null
  if (!targetId) return startedAt === null || ts >= startedAt
  // A worker that fails at once: the task failed before Orca named it, so the event still names the one before.
  const before = agents[targetId]?.startedAt ?? null
  return startedAt !== null && before !== null && before < startedAt && ts >= startedAt
}

function reason(event: FlowEvent, state: FlowState): string | null {
  switch (event.kind) {
    case 'command.failed':
      return after(event.summary, ': ')
    case 'task.blocked':
      return after(event.summary, 'Decision gate: ')
    case 'task.failed':
    case 'agent.failed': {
      const task = state.tasks[state.agents[event.entityId]?.taskId ?? event.entityId]
      // The task keeps the reason of its last try only.
      const last = task?.assigneeAgentId
      if (last && (event.kind === 'agent.failed' ? event.entityId !== last : !isFailureOf(event, last, state))) return null
      return (task?.state === 'FAILED' && task.result?.message?.trim().split('\n')[0]) || null
    }
    default:
      return null
  }
}

function after(text: string, mark: string): string | null {
  const at = text.indexOf(mark)
  return (at >= 0 && text.slice(at + mark.length).trim()) || null
}

/** A name for something Orca no longer reports: "Fix login: working → done" gives "Fix login". */
export function nameFromSummary({ summary }: FlowEvent): string {
  return (summary.includes('→') ? summary.replace(NEW_STATE, '') : summary).trim() || 'Unknown agent'
}

const MESSAGE_TYPE: Record<string, string> = { worker_done: 'Done', escalation: 'Needs help', question: 'Question', handoff: 'Handoff' }

/** "worker_done" → "Done"; a type without words of its own reads "Status update", not "status_update". */
export function messageTypeText(type: string): string {
  const words = type.replaceAll('_', ' ').trim()
  return MESSAGE_TYPE[type] ?? (words ? words[0].toUpperCase() + words.slice(1) : 'Message')
}
