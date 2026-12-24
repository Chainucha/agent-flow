// Layout: toolbar, collapsible/resizable explorer · canvas · inspector, bottom panel.
import { FlowCanvas } from './canvas/FlowCanvas.tsx'
import { ResizeHandle } from './components/overlays.tsx'
import { BottomPanel } from './lazy.tsx'
import { CompactAgents, CompactInspector } from './panels/CompactSwitch.tsx'
import { ReplayBar } from './panels/ReplayBar.tsx'
import { Explorer } from './panels/Explorer.tsx'
import { ExplorerRail } from './panels/ExplorerRail.tsx'
import { Inspector } from './panels/Inspector.tsx'
import { Toolbar } from './panels/Toolbar.tsx'
import { ConnectionNotice } from './components/ConnectionNotice.tsx'
import { LiveAnnouncer } from './components/LiveAnnouncer.tsx'
import { StarPrompt } from './components/StarPrompt.tsx'
import { Toasts } from './components/Toasts.tsx'
import { UpdateNotice } from './components/UpdateNotice.tsx'
import { useApp, useFlowView, useViewState } from './state/app-context.tsx'
import { useNextKey } from './panels/AttentionButton.tsx'
import { useSearchKey } from './state/search.ts'
import { useLayout } from './state/use-layout.ts'
import { useShortcutListKey } from './state/use-shortcut-list.tsx'
import { useTabTitle } from './state/use-tab-title.ts'

const MEDIUM_INSPECTOR_PX = 340
/** Width of the collapsed sidebar (icon rail). */
const RAIL_PX = 44
/** Height of the closed bottom panel: its tabs. */
const BOTTOM_BAR_PX = 36

export function App() {
  const { viewStore } = useApp()
  const view = useViewState()
  const flow = useFlowView()
  const layout = useLayout()
  const compact = layout === 'compact'
  useSearchKey(viewStore, compact)
  useNextKey(viewStore)
  useShortcutListKey()
  useTabTitle()
  const { panels } = view
  const showRight = !compact && panels.right && Boolean(view.selectedId)
  const maxRight = layout === 'medium' ? MEDIUM_INSPECTOR_PX : 760
  const rightWidth = Math.min(panels.rightWidth, maxRight)
  const caps = flow.state.capabilities
  return (
    <div className={`af-app ${compact ? 'af-compact' : ''}`} data-lost={(flow.mode === 'live' && flow.lost !== null) || undefined}>
      <LiveAnnouncer />
      <StarPrompt />
      <div>
        <Toolbar />
        <ConnectionNotice />
        <ReplayBar />
        <UpdateNotice />
        {flow.loaded && !caps.cliAvailable ? (
          <div className="af-banner">The orca CLI was not found, so orchestration runs, tasks and their controls are off. Set its path under Agent Flow in Orca Settings.</div>
        ) : null}
      </div>
      <div className="af-main" style={{ gridTemplateColumns: compact ? '[board-start] 1fr [board-end]' : `${panels.left ? `${panels.leftWidth}px auto` : `${RAIL_PX}px`} [board-start] 1fr [board-end] ${showRight ? `auto ${rightWidth}px` : ''}`.trim() }}>
        {!compact && panels.left ? (
          <>
            <aside className="af-side left" aria-label="Explorer">
              <Explorer />
            </aside>
            <ResizeHandle label="Sidebar width" direction="v" getSize={() => viewStore.get().panels.leftWidth} onResize={(leftWidth) => viewStore.setPanels({ leftWidth })} max={520} />
          </>
        ) : null}
        {!compact && !panels.left ? (
          <aside className="af-side left rail" aria-label="Explorer">
            <ExplorerRail />
          </aside>
        ) : null}
        <div className="af-center" inert={compact && Boolean(view.selectedId)} style={{ gridTemplateRows: compact ? 'auto 1fr' : panels.bottom ? `1fr auto ${panels.bottomHeight}px` : `1fr ${BOTTOM_BAR_PX}px` }}>
          {compact ? <CompactAgents /> : null}
          {compact && view.compactView !== 'board' ? null : <FlowCanvas />}
          {!compact && panels.bottom ? <ResizeHandle label="Bottom panel height" direction="h" invert getSize={() => viewStore.get().panels.bottomHeight} onResize={(bottomHeight) => viewStore.setPanels({ bottomHeight })} min={100} max={600} /> : null}
          {compact && view.compactView !== 'activity' ? null : (
            <section className="af-bottom" aria-label="Activity" data-open={compact || panels.bottom}>
              <BottomPanel whole={compact} />
            </section>
          )}
        </div>
        {showRight ? (
          <>
            <ResizeHandle label="Inspector width" direction="v" invert getSize={() => rightWidth} onResize={(rightWidth) => viewStore.setPanels({ rightWidth })} min={280} max={maxRight} />
            <aside className="af-side right" aria-label="Inspector">
              <Inspector />
            </aside>
          </>
        ) : null}
        {compact && view.selectedId ? <CompactInspector /> : null}
        <Toasts />
      </div>
    </div>
  )
}
