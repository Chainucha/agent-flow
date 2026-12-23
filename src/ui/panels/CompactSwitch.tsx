// The compact layout (Orca's side panel, a narrow window) has room for one thing: the agents as a list, or the board.
import { useEffect, useRef } from 'react'
import { isTypingTarget } from '../components/primitives.tsx'
import { Segmented } from '../components/ui/Controls.tsx'
import { ScrollArea } from '../components/ui/ScrollArea.tsx'
import type { AgentGroups } from '../graph/agent-groups.ts'
import { useApp, useViewState } from '../state/app-context.tsx'
import { closeInspector } from '../state/focus.ts'
import type { ViewState } from '../state/view-store.ts'
import { AgentSearch, AgentSections, useTopOnSearch } from './AgentList.tsx'
import { useAgentGroups } from './explorer-data.ts'
import { Inspector } from './Inspector.tsx'

/** The switch and the list. The list stays mounted under the board, so going back finds its scroll and open rows. */
export function CompactAgents() {
  const groups = useAgentGroups()
  const viewport = useTopOnSearch()
  const { compactView } = useViewState()
  return (
    <>
      <CompactSwitch needYou={groups.needYou} />
      <section className="af-side left" aria-label="Agents" hidden={compactView !== 'agents'}>
        <h2 className="af-sr-only">Agents</h2>
        <div className="af-side-find">
          <AgentSearch />
        </div>
        <ScrollArea className="af-scroll" ref={viewport}>
          <AgentSections groups={groups} />
        </ScrollArea>
      </section>
    </>
  )
}

function CompactSwitch({ needYou }: { needYou: AgentGroups['needYou'] }) {
  const { viewStore } = useApp()
  const { compactView } = useViewState()
  return (
    <div className="af-compact-switch">
      <Segmented<ViewState['compactView']>
        ariaLabel="Show"
        value={compactView}
        onChange={(next) => viewStore.set({ compactView: next })}
        options={[
          {
            value: 'agents',
            label: needYou ? (
              <>
                Agents <span className="af-compact-count">{needYou} need{needYou === 1 ? 's' : ''} you</span>
              </>
            ) : (
              'Agents'
            )
          },
          { value: 'board', label: 'Board' }
        ]}
      />
    </div>
  )
}

/** The Inspector over the list or the board. It takes the keyboard, because what is under it cannot be reached. */
export function CompactInspector() {
  const { viewStore } = useApp()
  const element = useRef<HTMLElement>(null)
  useEffect(() => element.current?.focus({ preventScroll: true }), [])
  return (
    <aside
      ref={element}
      tabIndex={-1}
      className="af-side right af-compact-inspector"
      aria-label="Inspector"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || isTypingTarget(event.target)) return
        event.preventDefault()
        closeInspector(viewStore)
      }}
    >
      <Inspector compact />
    </aside>
  )
}
