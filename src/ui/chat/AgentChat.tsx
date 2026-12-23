// The agent's conversation, styled like Orca's chat tab and built on assistant-ui: a centered
// column of messages (the person's as bubbles, the agent's as plain text), and tool calls as quiet
// grouped rows.
import { AssistantRuntimeProvider, ThreadPrimitive, useExternalStoreRuntime, type ThreadMessageLike } from '@assistant-ui/react'
import { useMemo } from 'react'
import type { AgentRecord } from '../../shared/model.ts'
import { ScrollArea } from '../components/ui/ScrollArea.tsx'
import { ChatAgentContext } from './ChatImage.tsx'
import { AssistantMessage, UserMessage } from './ChatMessages.tsx'
import { WorkingIndicator } from './ChatParts.tsx'
import { toThread, type ConversationMessage } from './conversation-to-thread.ts'

type Props = {
  agent: AgentRecord
  messages: ConversationMessage[]
  truncated: boolean
  working: boolean
  onLoadEarlier?: (() => void) | null
  loadingEarlier?: boolean
}

const MESSAGE_COMPONENTS = { UserMessage, AssistantMessage }

export function AgentChat({ agent, messages, truncated, working, onLoadEarlier, loadingEarlier }: Props) {
  const activity = working ? 'working' : agent.live ? 'paused' : 'ended'
  const thread = useMemo(() => toThread(messages, activity), [messages, activity])
  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    messages: thread as unknown as ThreadMessageLike[],
    convertMessage: (m) => m,
    isRunning: working,
    // The transcript is read-only here; the message box next to it sends.
    isDisabled: true,
    onNew: async () => {}
  })
  return (
    <ChatAgentContext.Provider value={agent.id}>
      <AssistantRuntimeProvider runtime={runtime}>
        <ThreadPrimitive.Root className="af-chat">
          <ScrollArea asChild className="af-chat-scroll">
            <ThreadPrimitive.Viewport className="af-chat-viewport" autoScroll>
              <div className="af-chat-column">
                {onLoadEarlier ? (
                  <button className="af-chat-earlier" onClick={onLoadEarlier} disabled={loadingEarlier}>
                    {loadingEarlier ? 'Loading…' : 'Load earlier messages'}
                  </button>
                ) : truncated ? (
                  <div className="af-chat-note">Showing the newest messages.</div>
                ) : null}
                <ThreadPrimitive.Empty>
                  <div className="af-chat-note">No messages yet.</div>
                </ThreadPrimitive.Empty>
                <ThreadPrimitive.Messages components={MESSAGE_COMPONENTS} />
                {working ? <WorkingIndicator /> : null}
              </div>
            </ThreadPrimitive.Viewport>
          </ScrollArea>
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </ChatAgentContext.Provider>
  )
}
