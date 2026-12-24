// The compact layout (Orca's side panel, a narrow window) has room for one thing: the agents as a list, the board, or what happened.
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
          { value: 'board', label: 'Board' },
          { value: 'activity', label: 'Activity', title: 'Timeline, messages, errors and history' }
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
  useEffect(() => {
    // Wherever the keyboard is: the toolbar's menu keeps it on its own button. On the document, so before the board, which
    // listens on the window and would close this without giving focus back. An open menu or dialog has used the key by then.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || isTypingTarget(event.target)) return
      event.preventDefault()
      closeInspector(viewStore)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [viewStore])
  return (
    <aside ref={element} tabIndex={-1} className="af-side right af-compact-inspector" aria-label="Inspector">
      <Inspector compact />
    </aside>
  )
}
