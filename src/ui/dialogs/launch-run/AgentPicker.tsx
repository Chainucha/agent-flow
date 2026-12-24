// Agents for a combined run: tap to include one. The ones that cannot start are only named, with the reason.
import * as RToggle from '@radix-ui/react-toggle-group'
import { TEAM_AGENTS, type TeamAgentStatus } from '../../../shared/prompt-actions/agents.ts'
import { AgentLogo } from '../../components/AgentLogo.tsx'

export function AgentPicker({ statuses, values, onChange }: { statuses: TeamAgentStatus[]; values: string[]; onChange: (values: string[]) => void }) {
  const agents = TEAM_AGENTS.map(({ id, label }) => ({ id, label, available: false, note: 'Not checked', ...statuses.find((status) => status.id === id) }))
  const usable = agents.filter((agent) => agent.available)
  const others = agents.filter((agent) => !agent.available)
  return (
    <>
      {usable.length ? (
        <RToggle.Root type="multiple" className="af-agent-picker" aria-label="Agents in this run" value={values} onValueChange={onChange}>
          {usable.map(({ id, label, note }) => (
            <RToggle.Item key={id} value={id} className="af-agent-option" aria-label={`${label}: ${note}`}>
              <AgentLogo agent={id} size={18} decorative />
              <span>
                <b>{label}</b>
                <small>{note}</small>
              </span>
            </RToggle.Item>
          ))}
        </RToggle.Root>
      ) : (
        <div className="af-note warn">None of these agents can start here. Install one of them, or add an account in Orca.</div>
      )}
      {[...new Set(others.map((agent) => agent.note))].map((note) => (
        <p key={note} className="af-agent-others">
          {others.filter((agent) => agent.note === note).map((agent) => agent.label).join(', ')}: {note.charAt(0).toLowerCase() + note.slice(1)}.
        </p>
      ))}
    </>
  )
}
