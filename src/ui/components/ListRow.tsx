// A two-line row that opens an agent or a task: logo with a status dot, name, details, and how it
// stands on the right.
import type { ReactNode } from 'react'
import { agentKindLabel } from '../graph/status.ts'
import type { VisualStatus } from '../graph/types.ts'
import type { RowKeys } from '../state/use-row-keys.ts'
import { AgentLogo } from './AgentLogo.tsx'
import { Icon } from './Icon.tsx'

type ListRowProps = {
  /** Its place in the list's keyboard order, from `useRowKeys`. */
  control: ReturnType<RowKeys['control']>
  name: string
  detail: ReactNode
  detailTitle?: string
  agentKind: string | null
  status: VisualStatus
  /** The words at the right end, e.g. "Done · 7m". */
  end: string
  endTitle?: string
  /** What a screen reader says after the name. The AI's name is added to it. */
  spoken: (string | null | undefined)[]
  current?: boolean
  onOpen: () => void
  /** Rows that belong to this one, behind a button of their own. */
  nested?: { label: string; open: boolean; onToggle: () => void }
}

export function ListRow({ control, name, detail, detailTitle, agentKind, status, end, endTitle, spoken, current, onOpen, nested }: ListRowProps) {
  return (
    <div className="af-list-item" data-nested={nested ? '' : undefined}>
      <button type="button" className="af-list-row" {...control} aria-label={[name, ...spoken, agentKind ? agentKindLabel(agentKind) : null].filter(Boolean).join(', ')} aria-current={current || undefined} onClick={onOpen}>
        <span className="af-list-logo">
          <AgentLogo agent={agentKind} size={20} />
          <span className="af-dot" data-status={status} />
        </span>
        <span className="af-list-name" title={name}>
          {name}
        </span>
        <span className="af-list-detail" title={detailTitle ?? (typeof detail === 'string' ? detail : undefined)}>
          {detail}
        </span>
        <span className="af-list-end" title={endTitle}>
          {end}
        </span>
      </button>
      {nested ? (
        <button type="button" className="af-list-nest" {...control} aria-expanded={nested.open} aria-label={nested.label} onClick={nested.onToggle}>
          <Icon name={nested.open ? 'down' : 'chevron'} size={14} />
        </button>
      ) : null}
    </div>
  )
}
