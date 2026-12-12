// Orca chat sessions (no terminal). Orca's plugin API has no way to message or answer them; the
// published plugin only recognizes them, to say so. A local build (local-chat/) can drive them.

/** A chat tab's pane key is `structured-agent-session-<Orca session id>:<tab>`. */
const STRUCTURED_PREFIX = 'structured-agent-session-'

export function chatSessionIdFromPaneKey(paneKey: string | null | undefined): string | null {
  if (!paneKey?.startsWith(STRUCTURED_PREFIX)) return null
  const id = paneKey.slice(STRUCTURED_PREFIX.length).split(':')[0]
  return /^[A-Za-z0-9_-]{4,200}$/.test(id) ? id : null
}

/** True for an Orca chat session that has no terminal. */
export function isChatOnly(agent: { paneKey?: string | null; terminalId?: string | null }): boolean {
  return Boolean(agent.paneKey?.startsWith(STRUCTURED_PREFIX)) && !agent.terminalId
}
