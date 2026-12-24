// Messages between agents: one line each, the full text one click away.
import { useEffect, useState } from 'react'
import { newRequestId } from '../../../shared/commands.ts'
import type { FlowState, MessageRecord } from '../../../shared/model.ts'
import { Button, Chip, EmptyState, timeAgo } from '../../components/primitives.tsx'
import { agentName } from '../../graph/agent-name.ts'
import { messageTypeText } from '../../graph/event-text.ts'
import { useApp } from '../../state/app-context.tsx'
import { useRowKeys } from '../../state/use-row-keys.ts'
import { MoreButton, NothingMatches, type ListProps } from './ListParts.tsx'

type Props = ListProps & {
  state: FlowState
  /** Oldest first, as the worker keeps them. */
  messages: MessageRecord[]
  opened: Readonly<Record<string, number>>
  onOpen: (key: string, shown: number) => void
}

/** Newest first, in the words on screen, so the filter finds what a person can read. */
export function messageRows(messages: readonly MessageRecord[], state: FlowState, query: string): { m: MessageRecord; type: string; who: string }[] {
  const name = (id: string | null, handle: string | null) => (id && state.agents[id] ? agentName(state.agents[id], state) : (handle ?? 'Unknown agent'))
  const q = query.trim().toLowerCase()
  return messages
    .map((m) => ({ m, type: messageTypeText(m.type), who: `${name(m.fromAgentId, m.fromHandle)} to ${name(m.toAgentId, m.toHandle)}` }))
    .filter(({ m, type, who }) => [type, who, m.subject, m.body].some((value) => value?.toLowerCase().includes(q)))
    .reverse()
}

export function Messages({ state, messages, query, onClearFilter, limit, onMore, opened, onOpen }: Props) {
  const { viewStore } = useApp()
  const rows = messageRows(messages, state, query)
  const shown = rows.slice(0, limit)
  const keys = useRowKeys(shown.map(({ m }) => m.id))
  if (!messages.length) return <EmptyState icon="message" title="No agent messages">Messages between the lead and its workers (handoffs, results, questions) appear here.</EmptyState>
  if (!rows.length) return <NothingMatches query={query} onClearFilter={onClearFilter} />
  return (
    <>
      <ul className="af-list" {...keys.list}>
        {shown.map(({ m, type, who }) => {
          const open = Boolean(opened[m.id])
          const textId = `af-message-${m.id}`
          const agentId = [m.fromAgentId, m.toAgentId].find((id) => id && state.agents[id])
          return (
            <li key={m.id}>
              <div className="af-event-row">
                <button type="button" className="af-list-main message" {...keys.control(m.id)} aria-expanded={open} aria-controls={open ? textId : undefined} onClick={() => onOpen(m.id, open ? 0 : 1)} title={`${who}\n${new Date(m.createdAt).toLocaleString()}\n${m.type}`}>
                  <span><Chip title={m.type} tone={m.type === 'worker_done' ? 'success' : m.type === 'escalation' || m.type === 'question' ? 'warning' : 'accent'}>{type}</Chip></span>
                  <span className="who">{who}</span>
                  <span className="what">{m.subject ?? m.body}</span>
                  <span className="when">{timeAgo(m.createdAt)}</span>
                </button>
              </div>
              {open ? (
                <div className="af-list-text" id={textId}>
                  <MessageText message={m} />
                  {agentId ? <Button size="sm" {...keys.control(m.id)} onClick={() => viewStore.set({ selectedId: agentId })}>Go to agent</Button> : null}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      <MoreButton total={rows.length} limit={limit} onMore={onMore} next={() => keys.focusRow(rows[limit].m.id)} />
    </>
  )
}

/** The board carries only the start of a long message; the rest is read when it is opened. */
export function MessageText({ message }: { message: MessageRecord }) {
  const { client } = useApp()
  const [full, setFull] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const cut = message.body?.endsWith('…') ?? false
  useEffect(() => {
    if (!cut) return
    let gone = false
    void client.transport.command({ requestId: newRequestId(), kind: 'entity.detail', params: { key: `message:${message.id}` } }).then((response) => {
      if (gone) return
      const text = response.ok ? (response.result as { text?: string }).text : undefined
      if (text) setFull(text)
      else setFailed(true)
    })
    return () => {
      gone = true
    }
  }, [client, cut, message.id])
  return (
    <>
      {message.subject ? <b>{message.subject}</b> : null}
      <div>{full ?? message.body ?? 'This message has no more text.'}</div>
      {failed ? <div className="af-muted">Couldn’t load the rest of this message.</div> : null}
    </>
  )
}
