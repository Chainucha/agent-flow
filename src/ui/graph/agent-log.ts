// The Log tab: everything Orca reported about one agent or task, in one order, in plain words.
import type { FlowEvent } from '../../shared/events.ts'
import type { FlowState, MessageRecord } from '../../shared/model.ts'
import { agentName } from './agent-name.ts'
import { messageTypeText } from './event-text.ts'
import { timelineEntries } from './timeline-groups.ts'
import type { VisualStatus } from './types.ts'

export type LogEntry = {
  key: string
  ts: number
  status: VisualStatus
  text: string
  /** The task, subagent, command or subject it is about. */
  detail: string | null
  /** The raw facts behind the words, for the tooltip. */
  raw: string
  /** Its text can be read in full. */
  message: MessageRecord | null
}

/** Newest first. `agentId` is null for a task that nobody has. */
export function agentLog(events: readonly FlowEvent[], agentId: string | null, state: FlowState): LogEntry[] {
  const messages = agentId ? state.messages.filter((m) => m.fromAgentId === agentId || m.toAgentId === agentId) : []
  // A message is listed as itself, not also as the event that it was sent.
  const listed = new Set(messages.map((m) => `message:${m.id}`))
  const name = (id: string | null, handle: string | null) => (id && state.agents[id] ? agentName(state.agents[id], state) : (handle ?? 'unknown agent'))
  return [
    ...timelineEntries(events.filter((event) => !listed.has(event.id)), state).map(({ event, text, status, about }): LogEntry => ({ key: event.id, ts: event.ts, status, text, detail: about && about.selectId !== agentId ? about.name : null, raw: `${event.summary}\n${event.kind}, from ${event.source}`, message: null })),
    ...state.toolCalls.filter((call) => agentId !== null && call.agentId === agentId).map((call): LogEntry => ({ key: `tool:${call.id}`, ts: call.at, status: call.phase === 'started' ? 'running' : 'ready', text: `${call.phase === 'started' ? 'Using' : 'Used'} ${call.tool}`, detail: call.summary === call.tool ? null : call.summary, raw: call.summary, message: null })),
    ...messages.map((m): LogEntry => {
      const who = m.fromAgentId === agentId ? `to ${name(m.toAgentId, m.toHandle)}` : `from ${name(m.fromAgentId, m.fromHandle)}`
      return { key: `message:${m.id}`, ts: m.createdAt, status: m.type === 'escalation' || m.type === 'question' ? 'blocked' : 'ready', text: `${messageTypeText(m.type)}, ${who}`, detail: m.subject ?? m.body, raw: m.type, message: m }
    })
  ].sort((a, b) => b.ts - a.ts)
}
