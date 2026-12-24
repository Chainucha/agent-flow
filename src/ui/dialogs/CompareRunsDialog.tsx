// Two saved runs side by side, the earlier one first: totals, then every task with what changed (regressions first).
import { Dialog } from '../components/overlays.tsx'
import { Button, Chip } from '../components/primitives.tsx'
import { compareRuns, earlierFirst, runTotals, type ComparableRun, type RowChange } from '../graph/compare-runs.ts'
import { formatElapsed } from '../graph/run-summary.ts'
import { formatTokens, STATUS_LABEL, taskStatus } from '../graph/status.ts'

const CHANGE: Record<RowChange, { label: string; tone: 'muted' | 'accent' | 'warning' | 'danger' | 'success' }> = {
  broke: { label: 'Now failing', tone: 'danger' },
  fixed: { label: 'Fixed', tone: 'success' },
  changed: { label: 'Changed', tone: 'accent' },
  slower: { label: 'Slower', tone: 'warning' },
  faster: { label: 'Faster', tone: 'success' },
  added: { label: 'New', tone: 'accent' },
  removed: { label: 'Not any more', tone: 'muted' },
  same: { label: 'Same', tone: 'muted' }
}

export function CompareRunsDialog({ runs, onClose }: { runs: [ComparableRun, ComparableRun]; onClose: () => void }) {
  // Not the order they were ticked in: "Now failing" must be about the later run.
  const [a, b] = earlierFirst(runs)
  const rows = compareRuns(a, b)
  const ta = runTotals(a)
  const tb = runTotals(b)
  const changed = rows.filter((r) => r.change !== 'same').length
  const cell = (side: (typeof rows)[number]['a']) =>
    side ? (
      <>
        <span className="af-dot" data-status={taskStatus(side)} /> {STATUS_LABEL[taskStatus(side)]}
        {side.durationMs != null ? <span className="af-muted"> · {formatElapsed(side.durationMs)}</span> : null}
        {side.retries ? <span className="af-muted"> · {side.retries} retr{side.retries === 1 ? 'y' : 'ies'}</span> : null}
      </>
    ) : (
      <span className="af-muted">—</span>
    )
  const total = (t: ReturnType<typeof runTotals>) => `${t.done}/${t.tasks} done${t.failed ? ` · ${t.failed} failed` : ''} · ${t.durationMs != null ? `${formatElapsed(t.durationMs)}${t.ongoing ? ' so far' : ''}` : 'time not recorded'} · ${formatTokens(t.tokens) ? `${formatTokens(t.tokens)} tokens` : 'tokens not reported'}`
  return (
    <Dialog title="Compare runs" onClose={onClose} wide footer={<Button variant="primary" onClick={onClose}>Close</Button>}>
      <div className="af-compare-head">
        <div><Chip tone="accent">Earlier</Chip> <span className="af-muted">{when(a)}</span><b title={a.run.objective}>{a.run.objective}</b><div className="af-muted">{total(ta)}</div></div>
        <div><Chip tone="accent">Later</Chip> <span className="af-muted">{when(b)}</span><b title={b.run.objective}>{b.run.objective}</b><div className="af-muted">{total(tb)}</div></div>
      </div>
      {a.run.startedAt === null || b.run.startedAt === null ? <div className="af-note warn">Orca did not report when both runs started, so which one came first is a guess.</div> : null}
      <div className="af-muted af-small">{rows.length} tasks, matched by name · {changed} differ</div>
      <div className="af-compare-table" role="table" aria-label="Tasks in the earlier and the later run">
        <div role="row" className="head">
          <span role="columnheader">Task</span>
          <span role="columnheader">Earlier</span>
          <span role="columnheader">Later</span>
          <span role="columnheader">Change</span>
        </div>
        {rows.map((row) => (
          <div role="row" key={row.name} className={row.change === 'same' ? 'same' : ''}>
            <span role="cell" title={row.name}>{row.name}</span>
            <span role="cell">{cell(row.a)}</span>
            <span role="cell">{cell(row.b)}</span>
            <span role="cell"><Chip tone={CHANGE[row.change].tone}>{CHANGE[row.change].label}</Chip></span>
          </div>
        ))}
      </div>
    </Dialog>
  )
}

const when = (run: ComparableRun) => (run.run.startedAt ? new Date(run.run.startedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'time not recorded')
