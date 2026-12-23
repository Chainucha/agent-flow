// Turns an agent's recorded conversation into assistant-ui messages. Claude stores a tool's result
// as a separate "user" entry and Orca as a "tool" message; it is paired back, by call id, onto the
// tool call that asked for it, so the thread reads like a chat instead of alternating raw entries.
import { openState, resultState, type AgentActivity, type ToolState } from './tool-state.ts'

export type ImageRef = { ref: string; mediaType: string; bytes: number }

export type ConversationBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string }
  | { type: 'tool-call'; name: string; input: string; callId?: string }
  | { type: 'tool-result'; output: string; isError: boolean; callId?: string; images?: ImageRef[] }
  | { type: 'image'; image: ImageRef }

export type ConversationMessage = { id: string; role: string; ts: number | null; blocks: ConversationBlock[]; model?: string | null; effort?: string | null }

/** Travels with the call to its row in the chat (assistant-ui passes `artifact` through). */
export type ToolArtifact = { state: ToolState }

type Part =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'tool-call'; toolCallId: string; toolName: string; argsText: string; result?: string; isError?: boolean; artifact: ToolArtifact }
  | { type: 'data-image'; data: ImageRef }

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: Part[]
  createdAt?: Date
  metadata: { custom: { model: string | null; effort: string | null } }
}

type ToolPart = Extract<Part, { type: 'tool-call' }>
type ToolResult = Extract<ConversationBlock, { type: 'tool-result' }>
type Call = { part: ToolPart; owner: ChatMessage; callId: string | undefined; movedOn: boolean }

export function toThread(messages: ConversationMessage[], activity: AgentActivity = 'ended'): ChatMessage[] {
  const out: ChatMessage[] = []
  /** Every tool call so far, oldest first; one can get its result turns later. */
  const calls: Call[] = []
  const byId = new Map<string, Call>()
  let current: ChatMessage | null = null

  const addCall = (call: Call): void => {
    calls.push(call)
    if (call.callId) byId.set(call.callId, call)
  }

  const settle = (block: ToolResult): boolean => {
    // By id when there is one. Only results without an id fall back to the oldest call without an id.
    const call = block.callId ? byId.get(block.callId) : calls.find((c) => !c.callId && c.part.result === undefined)
    if (!call) return false
    const next = resultFields(block)
    // A resumed session records "interrupted" first and the real result later: the real one stands.
    if (call.part.result !== undefined && next.artifact.state === 'stopped') return true
    Object.assign(call.part, next)
    for (const image of block.images ?? []) call.owner.content.push({ type: 'data-image', data: image })
    return true
  }

  for (const message of messages) {
    // Results first: whatever else the entry holds is a message of its own.
    const blocks = message.blocks.filter((block) => block.type !== 'tool-result' || !settle(block))
    if (!blocks.length) continue
    const onlyResults = blocks.every((b) => b.type === 'tool-result')
    const role = message.role === 'user' ? 'user' : 'assistant'
    // A result whose call is not in view still shows, inside the agent's turn.
    if (role === 'user' && onlyResults && current?.role === 'assistant') {
      appendParts(current, { ...message, blocks }, addCall)
      continue
    }
    // A later reply from the agent: older calls without a result are no longer "running".
    if (role === 'assistant' && blocks.some((b) => b.type === 'text')) for (const call of calls) call.movedOn = true
    // Consecutive assistant entries (one per tool step) render as one assistant turn.
    if (role === 'assistant' && current?.role === 'assistant') {
      appendParts(current, { ...message, blocks }, addCall)
      if (message.model) current.metadata.custom = { model: message.model, effort: message.effort ?? null }
      continue
    }
    current = { id: message.id, role, content: [], createdAt: message.ts ? new Date(message.ts) : undefined, metadata: { custom: { model: message.model ?? null, effort: message.effort ?? null } } }
    appendParts(current, { ...message, blocks }, addCall)
    if (current.content.length) out.push(current)
  }
  for (const call of calls) if (call.part.result === undefined) call.part.artifact = { state: openState(activity, call.movedOn) }
  return out.filter((m) => m.content.length > 0)
}

function resultFields(block: ToolResult): Pick<ToolPart, 'result' | 'isError' | 'artifact'> {
  const state = resultState(block.output, block.isError)
  return { result: block.output, isError: state === 'failed' || state === 'stopped', artifact: { state } }
}

function appendParts(target: ChatMessage, message: ConversationMessage, addCall: (call: Call) => void): void {
  message.blocks.forEach((block, i) => {
    switch (block.type) {
      case 'text':
        target.content.push({ type: 'text', text: block.text })
        break
      case 'thinking':
        if (target.role === 'assistant') target.content.push({ type: 'reasoning', text: block.text })
        break
      case 'tool-call': {
        // Only assistant messages may hold tool calls (assistant-ui refuses them in user messages).
        if (target.role !== 'assistant') {
          target.content.push({ type: 'text', text: `▸ ${block.name}` })
          break
        }
        const part: ToolPart = { type: 'tool-call', toolCallId: `${message.id}-${i}`, toolName: block.name, argsText: block.input, artifact: { state: 'pending' } }
        target.content.push(part)
        addCall({ part, owner: target, callId: block.callId, movedOn: false })
        break
      }
      case 'tool-result':
        if (target.role === 'assistant') target.content.push({ type: 'tool-call', toolCallId: `${message.id}-${i}`, toolName: 'result', argsText: '', ...resultFields(block) })
        else if (block.output.trim()) target.content.push({ type: 'text', text: '```\n' + block.output + '\n```' })
        for (const image of block.images ?? []) target.content.push({ type: 'data-image', data: image })
        break
      case 'image':
        target.content.push({ type: 'data-image', data: block.image })
        break
    }
  })
}
