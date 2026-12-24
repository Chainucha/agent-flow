// What the left sidebar lists, shared by the full sidebar and its collapsed icon rail.
import { useMemo } from 'react'
import type { AccountRecord, FlowState, RunRecord, TaskRecord } from '../../shared/model.ts'
import type { IconName } from '../components/Icon.tsx'
import { useNow } from '../components/primitives.tsx'
import { agentGroups, type AgentGroups } from '../graph/agent-groups.ts'
import { visibleTasks } from '../graph/visibility.ts'
import { useFlowView, useViewState } from '../state/app-context.tsx'
import type { ViewStore } from '../state/view-store.ts'
import { useProjectList } from './ProjectPicker.tsx'

export type SectionId = 'attention' | 'working' | 'waiting' | 'finished' | 'projects' | 'runs' | 'tasks' | 'resources'

/** Sidebar sections in order, with the icon the collapsed rail shows for each. */
export const SECTIONS: { id: SectionId; title: string; icon: IconName }[] = [
  { id: 'attention', title: 'Needs you', icon: 'alert' },
  { id: 'working', title: 'Working', icon: 'play' },
  { id: 'waiting', title: 'Waiting', icon: 'history' },
  { id: 'finished', title: 'Finished', icon: 'check' },
  { id: 'projects', title: 'Projects', icon: 'folder' },
  { id: 'runs', title: 'Runs', icon: 'flow' },
  { id: 'tasks', title: 'Tasks', icon: 'task' },
  { id: 'resources', title: 'Accounts and models', icon: 'account' }
]
export const sectionTitle = (id: SectionId) => SECTIONS.find((section) => section.id === id)!.title

export function useAgentGroups(): AgentGroups {
  const { state, mode } = useFlowView()
  const { search, runId, projectKey } = useViewState().filters
  // The same step as the toolbar's attention button, so both count the same.
  const now = useNow(true, 30_000)
  return useMemo(() => agentGroups(state, { search, runId, projectKey, now, replay: mode === 'replay' }), [state, search, runId, projectKey, now, mode])
}

export type BoardLists = { projects: ReturnType<typeof useProjectList>; runs: RunRecord[]; tasks: TaskRecord[]; accounts: AccountRecord[]; models: [string, number][] }

export function useBoardLists(): BoardLists {
  const { state } = useFlowView()
  const { filters } = useViewState()
  const projects = useProjectList()
  return useMemo(
    () => ({
      projects,
      runs: Object.values(state.runs).sort((a, b) => Number(b.state === 'active') - Number(a.state === 'active') || (b.startedAt ?? 0) - (a.startedAt ?? 0)),
      tasks: visibleTasks(state, filters),
      accounts: Object.values(state.accounts),
      models: modelsInUse(state, filters.runId)
    }),
    [projects, state, filters]
  )
}

/** The models of live agents, most used first. */
function modelsInUse(state: FlowState, runId: string): [string, number][] {
  const count = new Map<string, number>()
  for (const agent of Object.values(state.agents)) if (agent.live && agent.model && (runId === 'all' || agent.runId === runId)) count.set(agent.model, (count.get(agent.model) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/** The number on each section's header, and on the rail. */
export function sectionCounts({ counts }: AgentGroups, lists: BoardLists): Record<SectionId, number> {
  return { ...counts, projects: lists.projects.length, runs: lists.runs.length, tasks: lists.tasks.length, resources: lists.accounts.length + lists.models.length }
}

/** Folds the sidebar to its rail, or back. The keyboard stays on the button that undoes it. */
export function setSidebarOpen(viewStore: ViewStore, open: boolean): void {
  viewStore.setPanels({ left: open })
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`.af-side.left [aria-label="${open ? 'Collapse' : 'Expand'} sidebar"]`)?.focus())
}

/** Opens the sidebar on one section, with the keyboard on its header. */
export function openSection(viewStore: ViewStore, id: SectionId): void {
  viewStore.setPanels({ left: true, closedSections: { ...viewStore.get().panels.closedSections, [id]: false } })
  requestAnimationFrame(() => {
    const section = document.getElementById(`af-section-${id}`)
    section?.scrollIntoView({ block: 'start' })
    section?.querySelector('button')?.focus({ preventScroll: true })
  })
}
