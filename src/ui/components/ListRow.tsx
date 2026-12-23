// A two-line row that opens an agent or a task: logo with a status dot, name, details, and how it
// stands on the right.
import type { VisualStatus } from '../graph/types.ts'
import type { RowKeys } from '../state/use-row-keys.ts'
import { AgentLogo } from './AgentLogo.tsx'

type ListRowProps = {
  id: string
  /** Its place in the list's keyboard order, from `useRowKeys`. */
  control: ReturnType<RowKeys['control']>
  name: string
  detail: string
  agentKind: string | null
  status: VisualStatus
  /** The words at the right end, e.g. "Done · 7m". They say the status, so the dot is only decoration. */
  end: string
  endTitle?: string
  current?: boolean
  onOpen: (id: string) => void
}

export function ListRow({ id, control, name, detail, agentKind, status, end, endTitle, current, onOpen }: ListRowProps) {
  return (
    <button type="button" className="af-list-row" {...control} aria-current={current || undefined} onClick={() => onOpen(id)}>
      <span className="af-list-logo">
        <AgentLogo agent={agentKind} size={20} />
        <span className="af-dot" data-status={status} />
      </span>
      <span className="af-list-name" title={name}>
        {name}
      </span>
      <span className="af-list-detail" title={detail}>
        {detail}
      </span>
      <span className="af-list-end" title={endTitle}>
        {end}
      </span>
    </button>
  )
}
