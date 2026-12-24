// The Inspector for a selected Finished card: whose agents these are, and the list of them.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FlowState } from '../../shared/model.ts'
import { Button, useNow } from '../components/primitives.tsx'
import { ScrollArea } from '../components/ui/ScrollArea.tsx'
import { agentName } from '../graph/agent-name.ts'
import { foldableTasks } from '../graph/build-workflow.ts'
import { agentItems, taskItems, type FinishedItem } from '../graph/finished-items.ts'
import { FINISHED_CARD, outcomeSummary } from '../graph/finished.ts'
import { boardMembers, finishedMembers } from '../graph/members.ts'
import { visibleTasks } from '../graph/visibility.ts'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import { closeInspector } from '../state/focus.ts'
import { FinishedList } from './FinishedList.tsx'

export function FinishedCardPanel({ cardId, hidden, openedId, compact, onOpen }: { cardId: string; hidden: boolean; openedId: string | null; compact: boolean; onOpen: (id: string) => void }) {
  const { viewStore } = useApp()
  const { state } = useFlowView()
  const { filters, mode } = useViewState()
  // The same step as the board, so the card and the list count the same agents.
  const now = useNow(!hidden, 2000)
  const [query, setQuery] = useState(filters.search)
  const parentId = cardId.slice(FINISHED_CARD.length)
  const noun = mode === 'workflow' ? 'tasks' : 'agents'
  const items = useMemo<FinishedItem[]>(() => {
    // The board shows a Finished card only under All.
    const all = { ...filters, activeOnly: false }
    if (noun === 'tasks') {
      const tasks = visibleTasks(state, all).filter((task) => `lead:${task.runId}` === parentId)
      return taskItems(foldableTasks(tasks, state, now), state)
    }
    const members = boardMembers(state, all, now)
    return agentItems(finishedMembers(members, parentId), members.finished, state)
  }, [state, filters, now, noun, parentId])

  // Back from an opened agent: the keyboard continues at its row.
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!hidden && openedId) panel.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(openedId)}"]`)?.focus()
  }, [hidden, openedId])

  return (
    <div className="af-finished-panel" hidden={hidden} ref={panel}>
      <div className="af-panel-head">
        <span className="grow">
          Finished{noun === 'tasks' ? ' tasks' : ''} ({items.length})
        </span>
        <Button size="sm" iconOnly variant="ghost" icon="close" aria-label="Close inspector" onClick={() => closeInspector(viewStore)} />
      </div>
      <ScrollArea className="af-scroll">
        <div className="af-section">
          <strong>{parentTitle(parentId, state)}</strong>
          <div className="af-muted af-small">{outcomeSummary(items)}</div>
        </div>
        <FinishedList
          items={items}
          noun={noun}
          currentId={openedId}
          query={query}
          searchable
          onQuery={setQuery}
          onOpen={onOpen}
          onHistory={compact ? undefined : () => viewStore.set((s) => ({ bottomTab: 'history', panels: { ...s.panels, bottom: true } }))}
        />
      </ScrollArea>
    </div>
  )
}

/** The name on the card the Finished card hangs from. */
function parentTitle(id: string, state: FlowState): string {
  const agent = state.agents[id]
  if (agent) return agentName(agent, state)
  if (id.startsWith('team:')) return id.split(':').slice(2).join(':')
  const key = id.slice('ws:'.length)
  return Object.values(state.worktrees).find((w) => w.path === key || w.id === key)?.name ?? key.split('/').pop() ?? key
}
