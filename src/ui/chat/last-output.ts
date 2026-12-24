// The last answer each agent's Chat tab showed, so opening it again shows that at once while the
// worker is asked what is new. Kept apart per agent and only for the agents viewed most recently.
import type { ConversationMessage } from './conversation-to-thread.ts'

export type Output =
  | { kind: 'conversation'; source: string; provider: string | null; messages: ConversationMessage[]; truncated: boolean; push?: boolean }
  | { kind: 'lines'; source: string; lines: string[]; truncated: boolean; events?: boolean }

export type ShownOutput = { output: Output; version: string | null }

export class LastOutputs {
  private byAgent = new Map<string, ShownOutput>()

  constructor(private readonly max = 12) {}

  get(agentId: string): ShownOutput | null {
    return this.byAgent.get(agentId) ?? null
  }

  set(agentId: string, shown: ShownOutput): void {
    this.byAgent.delete(agentId)
    this.byAgent.set(agentId, shown)
    if (this.byAgent.size > this.max) this.byAgent.delete(this.byAgent.keys().next().value as string)
  }
}
