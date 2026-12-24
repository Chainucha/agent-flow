// What the board says when it has no cards: still connecting, nothing there yet, or everything filtered out.
import type { ReactNode } from 'react'
import { Button, EmptyState } from '../components/primitives.tsx'
import { hiddenByActive } from '../graph/project-filter.ts'
import { openAttention, useAttention } from '../panels/AttentionButton.tsx'
import { StartRunButton } from '../panels/toolbar/StartRunButton.tsx'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import { goOnInInspector } from '../state/focus.ts'

export function EmptyBoard() {
  const { viewStore } = useApp()
  const { loaded, error, state, mode: source } = useFlowView()
  const view = useViewState()
  const { mode, filters } = view
  const show = (label: string, change: Partial<typeof filters>) => <Button onClick={() => viewStore.setFilters(change)}>{label}</Button>
  const [title, below]: [string, ReactNode] = !loaded
    ? [error ? 'Not connected' : 'Connecting to Orca…', error]
    : mode === 'hierarchy' && !Object.keys(state.agents).length
      ? ['No agents yet', <><p>Start one in Orca and it shows up here.</p><StartRunButton /></>]
      : mode === 'workflow' && !Object.keys(state.tasks).length
        ? ['No tasks yet', <><p>This view shows the tasks of a run. Start one and they appear here.</p><StartRunButton /></>]
        : hiddenByActive(state, view, Date.now(), { foldFinished: source === 'live' })
          ? ['Nothing is running right now', <Quiet>{show('Show all', { activeOnly: false })}</Quiet>]
          : filters.runId !== 'all' || filters.projectKey !== 'all'
            ? ['Nothing here matches these filters', show('Clear filters', { runId: 'all', projectKey: 'all' })]
            : ['Nothing to show', 'Everything here has been put away. It is still under Finished, or in History.']
  return (
    <div className="af-canvas" style={{ display: 'grid', placeItems: 'center' }}>
      <EmptyState title={title}>{below}</EmptyState>
    </div>
  )
}

/** Between two pieces of work: first what waits for the person, else a new run. */
function Quiet({ children }: { children: ReactNode }) {
  const { viewStore } = useApp()
  const needing = useAttention()
  const [first] = needing
  const open = () => {
    openAttention(viewStore, first)
    // Its card may fill the board, and this button is gone then.
    goOnInInspector()
  }
  return (
    <>
      <p>{!first ? 'Start a run, or look at what has finished.' : needing.length > 1 ? `${needing.length} things still need you.` : 'One thing still needs you.'}</p>
      <div className="af-empty-actions">
        {first ? <Button variant="primary" title={`${first.title}: ${first.detail}`} onClick={open}>{needing.length > 1 ? 'Open the first one' : 'Open it'}</Button> : <StartRunButton />}
        {children}
      </div>
    </>
  )
}
