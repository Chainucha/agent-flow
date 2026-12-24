// Saved orchestration runs: replay, export, and compare two of them.
import { useCallback, useEffect, useState } from 'react'
import { newRequestId } from '../../../shared/commands.ts'
import { Button, EmptyState } from '../../components/primitives.tsx'
import { CompareRunsDialog } from '../../dialogs/CompareRunsDialog.tsx'
import { useApp, useFlowView } from '../../state/app-context.tsx'
import type { ReplayRecord } from '../../state/flow-client.ts'
import { openSection } from '../explorer-data.ts'
import { useRowKeys } from '../../state/use-row-keys.ts'
import { LoadingRows, MoreButton, NothingMatches, type ListProps } from './ListParts.tsx'

type Summary = { id: string; objective: string; state: string; startedAt: number | null; endedAt: number | null; taskCount: number; savedAt: number }

export function History({ query, onClearFilter, limit, onMore }: ListProps) {
  const { client, toast, viewStore, openDialog } = useApp()
  const flow = useFlowView()
  const [runs, setRuns] = useState<Summary[] | 'loading' | 'failed'>('loading')
  /** Up to two runs picked for comparison, in the order picked (first is A). */
  const [picked, setPicked] = useState<string[]>([])
  const togglePick = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list.slice(-1), id]))

  const list = useCallback(async () => {
    setRuns('loading')
    const response = await client.transport.command({ requestId: newRequestId(), kind: 'history.list', params: {} })
    setRuns(response.ok ? (response.result as Summary[]) : 'failed')
  }, [client])
  useEffect(() => void list(), [list])

  const q = query.trim().toLowerCase()
  const rows = Array.isArray(runs) ? runs.filter((run) => run.objective.toLowerCase().includes(q)) : []
  const shown = rows.slice(0, limit)
  const keys = useRowKeys(shown.map((run) => run.id))

  const load = async (runId: string): Promise<ReplayRecord | null> => {
    const response = await client.transport.command({ requestId: newRequestId(), kind: 'history.load', params: { runId } })
    if (!response.ok) {
      toast(response.error.message, 'failed')
      return null
    }
    return response.result as ReplayRecord
  }

  const compare = async () => {
    if (picked.length !== 2) return
    const [a, b] = await Promise.all(picked.map(load))
    if (a && b) openDialog((close) => <CompareRunsDialog a={a} b={b} onClose={close} />)
  }

  const replay = async (runId: string) => {
    const record = await load(runId)
    if (!record) return
    client.enterReplay(record)
    viewStore.setFilters({ runId })
    // Where there is room for one thing, the replay is what to look at.
    viewStore.set({ compactView: 'board' })
  }

  const exportRun = async (runId: string) => {
    const record = await load(runId)
    if (!record) return
    const summary = summarize(record)
    const blob = new Blob([summary], { type: 'text/markdown' })
    const name = `agent-flow-${runId}.md`
    const frame = (globalThis as { orca?: { files?: { saveAs(o: { suggestedName: string; mimeType: string; data: string }): Promise<unknown> } } }).orca
    if (frame?.files) await frame.files.saveAs({ suggestedName: name, mimeType: 'text/markdown', data: summary })
    else {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = name
      a.click()
      URL.revokeObjectURL(a.href)
    }
  }

  if (runs === 'loading') return <LoadingRows label="Loading history…" />
  if (runs === 'failed')
    return (
      <div className="af-empty" role="alert">
        <span>Couldn’t load history.</span>
        <Button onClick={() => void list()}>Try again</Button>
      </div>
    )
  if (!runs.length) return <EmptyState icon="history" title="No saved runs yet">Agent Flow saves each orchestration run as it changes, so finished runs can be replayed later.</EmptyState>
  if (!rows.length) return <NothingMatches query={query} onClearFilter={onClearFilter} />
  return (
    <>
      <div className="af-section af-compare-bar">
        <span className="af-muted">{picked.length === 0 ? 'Pick two runs to compare them.' : picked.length === 1 ? 'Pick one more run.' : '2 runs picked.'}</span>
        <Button size="sm" variant={picked.length === 2 ? 'primary' : undefined} disabled={picked.length !== 2} onClick={() => void compare()}>Compare</Button>
        {picked.length ? <Button size="sm" variant="ghost" onClick={() => setPicked([])}>Clear</Button> : null}
      </div>
      <ul className="af-list" {...keys.list}>
        {shown.map((run) => (
          <li key={run.id} className="af-list-run">
            <label className="af-compare-pick" title="Pick for comparison">
              <input type="checkbox" {...keys.control(run.id)} checked={picked.includes(run.id)} onChange={() => togglePick(run.id)} aria-label={`Compare: ${run.objective}`} />
              {picked.includes(run.id) ? <b>{picked.indexOf(run.id) === 0 ? 'A' : 'B'}</b> : null}
            </label>
            <span className="af-dot" data-status={run.state === 'completed' ? 'done' : run.state === 'failed' ? 'failed' : run.state === 'active' ? 'running' : 'idle'} />
            <span className="what" title={run.objective}>{run.objective}</span>
            <span className="when">{run.taskCount} tasks · {run.startedAt ? new Date(run.startedAt).toLocaleDateString() : '—'}</span>
            <Button size="sm" icon="play" {...keys.control(run.id)} disabled={flow.mode === 'replay' && flow.replay?.runId === run.id} onClick={() => void replay(run.id)}>Replay</Button>
            <Button size="sm" icon="download" {...keys.control(run.id)} onClick={() => void exportRun(run.id)}>Export</Button>
          </li>
        ))}
      </ul>
      <MoreButton total={rows.length} limit={limit} onMore={onMore} next={() => keys.focusRow(rows[limit].id)} />
      <p className="af-list-note">
        Agent Flow keeps the last 60 runs. Agents outside a run are in{' '}
        <button type="button" className="af-link" onClick={() => openSection(viewStore, 'finished')}>
          Finished
        </button>
        , in the list of agents.
      </p>
    </>
  )
}

function summarize(record: ReplayRecord): string {
  const lines = [`# ${record.run.objective}`, '', `Run \`${record.run.id}\` · ${record.run.state} · saved ${new Date(record.savedAt).toLocaleString()}`, '', '## Tasks', '']
  for (const task of record.tasks) lines.push(`- **${task.displayName ?? task.title}** — ${task.state}${task.result?.outcome ? ` (${task.result.outcome})` : ''}${task.retryCount ? `, ${task.retryCount} retries` : ''}`)
  lines.push('', '## Agents', '')
  for (const agent of record.agents) lines.push(`- ${agent.role}: ${agent.title ?? agent.id}${agent.agent ? ` · ${agent.agent}` : ''}${agent.model ? ` · ${agent.model}` : ''}${agent.effort ? ` (${agent.effort})` : ''} — ${agent.state}`)
  lines.push('', '## Timeline', '')
  for (const event of [...record.events].sort((a, b) => a.ts - b.ts)) lines.push(`- ${new Date(event.ts).toISOString()} \`${event.kind}\` ${event.summary}`)
  return lines.join('\n') + '\n'
}
