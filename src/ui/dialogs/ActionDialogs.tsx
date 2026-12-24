// Forms for actions that need input. Each submits one validated command; the worker re-validates.
import { useId, useState } from 'react'
import type { CommandKind } from '../../shared/commands.ts'
import { Dialog } from '../components/overlays.tsx'
import { Button, Field } from '../components/primitives.tsx'
import { agentKindLabel } from '../graph/status.ts'
import { useApp, useFlowView } from '../state/app-context.tsx'
import { AgentLogo } from '../components/AgentLogo.tsx'
import { MultiSelect } from '../components/ui/Menu.tsx'
import { Select, type SelectOption } from '../components/ui/Select.tsx'

const agentOptions = (agents: string[]): SelectOption[] => agents.map((a) => ({ value: a, label: agentKindLabel(a), icon: <AgentLogo agent={a} size={14} decorative /> }))

const AGENTS = ['claude', 'codex', 'antigravity', 'gemini', 'opencode', 'cursor']
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']

function CoordinatorNote({ kind }: { kind: CommandKind }) {
  const { state } = useFlowView()
  const cap = state.capabilities.commands[kind]
  if (!cap || cap.mode !== 'coordinator') return null
  return <div className="af-note warn">{cap.reason}</div>
}

/** Sends a form's command. The form closes when its text has arrived somewhere, and stays open with the reason when not. */
function useSend(onClose: () => void) {
  const { runCommand } = useApp()
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const send = async (kind: CommandKind, params: Record<string, unknown>) => {
    setBusy(true)
    setRefused(null)
    try {
      const response = await runCommand(kind, params)
      // The command for the coordinator holds everything typed here.
      if (response?.ok || response?.manual) onClose()
      else if (response) setRefused(response.error.message)
    } finally {
      setBusy(false)
    }
  }
  return { send, busy, refused }
}

function Footer({ onClose, onSubmit, label, disabled, busy, refused }: { onClose: () => void; onSubmit: () => void; label: string; disabled?: boolean; busy: boolean; refused: string | null }) {
  return (
    <>
      {refused ? <span className="af-form-hint" data-refused>{refused}</span> : null}
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" onClick={onSubmit} disabled={disabled || busy}>
        {label}
      </Button>
    </>
  )
}

export function RetryDialog({ taskId, runId, mode, onClose }: { taskId: string; runId: string; mode: 'retry' | 'dispatch'; onClose: () => void }) {
  const form = useSend(onClose)
  const { state } = useFlowView()
  const task = state.tasks[taskId]
  const last = task?.assigneeAgentId ? state.agents[task.assigneeAgentId] : undefined
  const [agent, setAgent] = useState(last?.agent ?? 'claude')
  const [model, setModel] = useState(last?.model ?? '')
  const [effort, setEffort] = useState(last?.effort ?? '')
  const [worktree, setWorktree] = useState('new-child')
  const ids = useId()
  // A model belongs to its agent: Codex cannot run the Claude model of the last attempt.
  const pickAgent = (next: string) => {
    const same = next === last?.agent
    setAgent(next)
    setModel((same && last.model) || '')
    setEffort((same && last.effort) || '')
  }
  const known = [...new Set(Object.values(state.agents).flatMap((a) => (a.agent === agent && a.model ? [a.model] : [])))].sort()
  const kind: CommandKind = mode === 'retry' ? 'task.retry' : 'task.dispatch'
  const submit = () => void form.send(kind, { taskId, runId, agent, ...(model ? { model } : {}), ...(model && effort ? { effort } : {}), worktree })
  return (
    <Dialog title={`${mode === 'retry' ? 'Retry' : 'Dispatch'}: ${task?.displayName ?? task?.title ?? taskId}`} onClose={onClose} footer={<Footer {...form} onClose={onClose} onSubmit={submit} label={mode === 'retry' ? 'Retry' : 'Dispatch'} />}>
      <CoordinatorNote kind={kind} />
      <Field label="Agent">
        <Select ariaLabel="Agent" value={agent} onChange={pickAgent} options={agentOptions([...new Set([agent, ...AGENTS])])} />
      </Field>
      <Field label="Model">
        <input className="af-input" value={model} onChange={(e) => setModel(e.target.value.trim())} placeholder={`Default of ${agentKindLabel(agent)}`} list={`${ids}models`} aria-describedby={`${ids}hint`} />
      </Field>
      <datalist id={`${ids}models`}>
        {known.map((id) => <option key={id} value={id} />)}
      </datalist>
      <Field label="Effort">
        <Select ariaLabel="Effort" value={model ? effort : ''} onChange={setEffort} disabled={!model} options={[{ value: '', label: 'Default' }, ...EFFORTS.map((e) => ({ value: e, label: e }))]} />
      </Field>
      <p className="af-field-hint" id={`${ids}hint`}>Write the full id of a model, or leave it empty for the default. The effort can be set once a model is named.</p>
      <Field label="Worktree">
        <Select
          ariaLabel="Worktree"
          value={worktree}
          onChange={setWorktree}
          options={[
            { value: 'new-child', label: 'New child worktree', hint: 'Isolated branch for this attempt' },
            { value: 'current', label: 'Coordinator’s worktree', hint: 'Works in the same checkout' }
          ]}
        />
      </Field>
    </Dialog>
  )
}

export function TaskDialog({ runId, deps, onClose }: { runId: string; deps: string[]; onClose: () => void }) {
  const form = useSend(onClose)
  const { state } = useFlowView()
  const [title, setTitle] = useState('')
  const [spec, setSpec] = useState('')
  const [selectedDeps, setSelectedDeps] = useState<string[]>(deps)
  const runTasks = Object.values(state.tasks).filter((task) => task.runId === runId)
  const submit = () => void form.send('task.create', { runId, title, spec, deps: selectedDeps })
  return (
    <Dialog title="New task" onClose={onClose} footer={<Footer {...form} onClose={onClose} onSubmit={submit} label="Create task" disabled={!title.trim() || !spec.trim()} />}>
      <CoordinatorNote kind="task.create" />
      <Field label="Title">
        <input className="af-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Spec and acceptance criteria">
        <textarea className="af-textarea" rows={8} value={spec} maxLength={60000} onChange={(e) => setSpec(e.target.value)} />
      </Field>
      <Field label="Depends on">
        <MultiSelect ariaLabel="Depends on" placeholder="No dependencies" values={selectedDeps} onChange={setSelectedDeps} options={runTasks.map((task) => ({ value: task.id, label: task.displayName ?? task.title }))} />
      </Field>
    </Dialog>
  )
}

export function LaunchDialog({ workspaceId, onClose }: { workspaceId: string; onClose: () => void }) {
  const form = useSend(onClose)
  const [agent, setAgent] = useState('claude')
  const [prompt, setPrompt] = useState('')
  const submit = () => void form.send('agent.launch', { workspaceId, agent, ...(prompt.trim() ? { prompt } : {}) })
  return (
    <Dialog title="Launch agent" onClose={onClose} footer={<Footer {...form} onClose={onClose} onSubmit={submit} label="Launch" />}>
      <div className="af-note">Orca starts the agent with your usual settings and the account Orca has selected for it.</div>
      <Field label="Agent">
        <Select ariaLabel="Agent" value={agent} onChange={setAgent} options={agentOptions(AGENTS)} />
      </Field>
      <Field label="First prompt (optional)">
        <textarea className="af-textarea" rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </Field>
    </Dialog>
  )
}

export function MessageDialog({ runId, to, onClose }: { runId: string; to: string; onClose: () => void }) {
  const form = useSend(onClose)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const submit = () => void form.send('message.send', { runId, to, subject, body })
  return (
    <Dialog title={`Message ${to}`} onClose={onClose} footer={<Footer {...form} onClose={onClose} onSubmit={submit} label="Send" disabled={!subject.trim() || !body.trim()} />}>
      <CoordinatorNote kind="message.send" />
      <Field label="Subject">
        <input className="af-input" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
      </Field>
      <Field label="Message">
        <textarea className="af-textarea" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
    </Dialog>
  )
}

export function GateDialog({ gateId, runId, onClose }: { gateId: string; runId: string; onClose: () => void }) {
  const form = useSend(onClose)
  const { state } = useFlowView()
  const gate = state.gates[gateId]
  const [resolution, setResolution] = useState('')
  const submit = () => void form.send('gate.resolve', { gateId, runId, resolution })
  return (
    <Dialog title="Answer decision" onClose={onClose} footer={<Footer {...form} onClose={onClose} onSubmit={submit} label="Send answer" disabled={!resolution.trim()} />}>
      <CoordinatorNote kind="gate.resolve" />
      <div className="af-pre">{gate?.question ?? gateId}</div>
      <Field label="Your answer">
        <textarea className="af-textarea" rows={4} value={resolution} onChange={(e) => setResolution(e.target.value)} />
      </Field>
    </Dialog>
  )
}
