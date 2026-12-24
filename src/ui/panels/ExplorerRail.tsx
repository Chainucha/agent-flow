// The left sidebar folded into a narrow strip: one icon per section with its count. Clicking an
// icon opens the sidebar on that section; the top button just opens it.
import { Icon } from '../components/Icon.tsx'
import { Button } from '../components/primitives.tsx'
import { Tip } from '../components/ui/Controls.tsx'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import { openSearch } from '../state/search.ts'
import { useKeyHint } from '../state/shortcuts.ts'
import { openSection, sectionCounts, SECTIONS, setSidebarOpen, useAgentGroups, useBoardLists } from './explorer-data.ts'

export function ExplorerRail() {
  const { viewStore } = useApp()
  const { loaded } = useFlowView()
  const { search } = useViewState().filters
  const keyHint = useKeyHint()
  const counts = sectionCounts(useAgentGroups(), useBoardLists())
  return (
    <nav className="af-rail" aria-label="Explorer (collapsed)">
      <Button size="sm" iconOnly variant="ghost" icon="expandRight" title="Expand the sidebar" aria-label="Expand sidebar" onClick={() => setSidebarOpen(viewStore, true)} />
      <Button size="sm" iconOnly variant="ghost" icon="search" title={search ? `Find an agent: “${search}”` : `Find an agent${keyHint('/')}`} aria-label="Find an agent" aria-pressed={Boolean(search)} onClick={() => openSearch(viewStore, false)} />
      <span className="af-rail-sep" aria-hidden />
      {SECTIONS.map(({ id, title, icon }) => {
        const count = counts[id]
        const text = loaded ? `${count}` : '…'
        return (
          <Tip key={id} content={`${title}: ${text}`} side="right">
            <button type="button" className="af-btn ghost sm af-rail-item" data-urgent={id === 'attention' && count > 0 ? '' : undefined} aria-label={`${title}, ${text}. Open in sidebar`} onClick={() => openSection(viewStore, id)}>
              <Icon name={icon} size={14} />
              <span className="af-rail-count" aria-hidden>
                {!loaded ? '' : count > 99 ? '99+' : count}
              </span>
            </button>
          </Tip>
        )
      })}
    </nav>
  )
}
