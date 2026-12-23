// Left sidebar: the agents by how they stand, then projects, runs, tasks, accounts and models.
import type { ReactNode } from 'react'
import { Icon } from '../components/Icon.tsx'
import { Button, Chip, StatusDot } from '../components/primitives.tsx'
import { ScrollArea } from '../components/ui/ScrollArea.tsx'
import { shortModel, taskStatus } from '../graph/status.ts'
import type { VisualStatus } from '../graph/types.ts'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import { requestFocus } from '../state/focus.ts'
import { isSectionClosed } from '../state/view-store.ts'
import { AgentSearch, AgentSections, useTopOnSearch } from './AgentList.tsx'
import { sectionCounts, setSidebarOpen, useAgentGroups, useBoardLists, type SectionId } from './explorer-data.ts'
import { RowList, Section, type SideRow } from './SidebarSection.tsx'

export function Explorer() {
  const { viewStore } = useApp()
  const { state, loaded } = useFlowView()
  const view = useViewState()
  const groups = useAgentGroups()
  const viewport = useTopOnSearch()
  const lists = useBoardLists()
  const counts = sectionCounts(groups, lists)

  const section = (id: SectionId, list: ReactNode) => (
    <Section id={id} count={counts[id]} open={!isSectionClosed(view.panels, id)} onOpen={(open) => viewStore.setPanels({ closedSections: { ...viewStore.get().panels.closedSections, [id]: !open } })}>
      {list}
    </Section>
  )
  const filterRow = (kind: 'projectKey' | 'runId', id: string, props: Omit<LineProps, 'control' | 'onClick'>): SideRow => {
    const chosen = view.filters[kind] === id
    return { id, render: (control) => <Line {...props} control={control} pressed={chosen} onClick={() => viewStore.setFilters({ [kind]: chosen ? 'all' : id })} /> }
  }

  return (
    <>
      <h2 className="af-sr-only">Explorer</h2>
      <div className="af-side-find">
        <AgentSearch />
        <Button size="sm" iconOnly variant="ghost" icon="collapseLeft" title="Collapse the sidebar to icons" aria-label="Collapse sidebar" onClick={() => setSidebarOpen(viewStore, false)} />
      </div>
      <ScrollArea className="af-scroll" ref={viewport}>
        <AgentSections groups={groups} onHistory={() => viewStore.set((s) => ({ bottomTab: 'history', panels: { ...s.panels, bottom: true } }))} />
        {loaded ? (
          <>
            {section(
              'projects',
              lists.projects.length ? (
                <RowList section="projects" rows={lists.projects.map((p) => filterRow('projectKey', p.key, { status: p.live ? 'running' : 'idle', label: p.name, meta: p.live ? `${p.live} live` : p.total ? `${p.total}` : undefined }))} />
              ) : (
                <p className="af-side-note">No projects yet.</p>
              )
            )}
            {section(
              'runs',
              lists.runs.length ? (
                <RowList section="runs" rows={lists.runs.map((run) => filterRow('runId', run.id, { status: run.state === 'active' ? 'running' : run.state === 'completed' ? 'done' : run.state, label: run.objective, meta: `${run.taskCount}` }))} />
              ) : (
                <p className="af-side-note">No orchestration runs.</p>
              )
            )}
            {section(
              'tasks',
              lists.tasks.length ? (
                <RowList
                  section="tasks"
                  rows={lists.tasks.map((task) => ({
                    id: task.id,
                    render: (control) => (
                      <Line
                        control={control}
                        status={taskStatus(task)}
                        label={task.displayName ?? task.title}
                        meta={task.state.toLowerCase()}
                        current={view.selectedId === task.id}
                        onClick={() => {
                          viewStore.set({ selectedId: task.id })
                          requestFocus(task.id)
                        }}
                      />
                    )
                  }))}
                />
              ) : (
                <p className="af-side-note">{view.filters.activeOnly && Object.keys(state.tasks).length ? 'No tasks are active. Choose All to see the rest.' : 'No tasks yet.'}</p>
              )
            )}
            {section(
              'resources',
              <div className="af-side-list">
                <h4 className="af-list-head">Accounts</h4>
                <ul className="af-list">
                  {lists.accounts.map((account) => (
                    <li key={account.id} className="af-side-line" title={account.id}>
                      <Icon name="account" size={13} />
                      <span className="label">{state.labels.accountTeams[account.id] ? `${state.labels.accountTeams[account.id]} · ` : ''}{account.email ?? account.id}</span>
                      <Chip>{account.provider}</Chip>
                      {account.active ? <Chip tone="success" title="Account Orca uses for new launches">active</Chip> : null}
                    </li>
                  ))}
                </ul>
                {lists.accounts.length ? null : <p className="af-side-note">No accounts found.</p>}
                <h4 className="af-list-head">Models in use</h4>
                <ul className="af-list">
                  {lists.models.map(([model, agents]) => (
                    <li key={model} className="af-side-line" title={model}>
                      <Icon name="cpu" size={13} />
                      <span className="label">{shortModel(model)}</span>
                      <span className="meta">{agents} live</span>
                    </li>
                  ))}
                </ul>
                {lists.models.length ? null : <p className="af-side-note">No live agent names its model.</p>}
              </div>
            )}
          </>
        ) : null}
      </ScrollArea>
    </>
  )
}

type LineProps = { control: Parameters<SideRow['render']>[0]; status: VisualStatus; label: string; meta?: string; /** For a row that filters the board. */ pressed?: boolean; /** For a row that opens something. */ current?: boolean; onClick: () => void }

function Line({ control, status, label, meta, pressed, current, onClick }: LineProps) {
  return (
    <button type="button" className="af-side-line" {...control} aria-pressed={pressed} aria-current={current || undefined} onClick={onClick} title={label}>
      <StatusDot status={status} />
      <span className="label">{label}</span>
      {meta ? <span className="meta">{meta}</span> : null}
    </button>
  )
}
