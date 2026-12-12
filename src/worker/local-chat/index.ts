// Driving Orca chat sessions through Orca's private local runtime (the connection the `orca` CLI
// and Orca's mobile app use). Orca's community directory does not allow published plugins to do
// this, so this folder is bundled ONLY by `npm run build:local` (esbuild define __AF_LOCAL_CHAT__)
// into .local/plugin for your own machine; the published build has none of it and reports
// `chatSend: false`.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { ChatSupport } from '../pending/pending-request.ts'
import { answerChatPending, readChatPending } from './chat-pending.ts'
import { sendChatMessage } from './chat-send.ts'
import { callOrcaRuntime, orcaUserDataDir } from './orca-runtime-client.ts'

export type LocalChat = ChatSupport & {
  send: (sessionId: string, text: string) => Promise<unknown>
  /** Orca's own attachments folder, so a chat session gets `@"<path>"` as a real attachment. */
  attachmentsRoot: () => string | null
}

export const localChat: LocalChat = {
  read: (sessionId) => readChatPending(callOrcaRuntime, sessionId),
  answer: (sessionId, itemId, revision, optionIds, confirmed, log, sleep) => answerChatPending(callOrcaRuntime, sessionId, itemId, revision, optionIds, confirmed, log, sleep),
  send: (sessionId, text) => sendChatMessage(sessionId, text),
  attachmentsRoot: () => {
    const dir = orcaUserDataDir()
    return existsSync(dir) ? join(dir, 'agent-session-attachments') : null
  }
}
