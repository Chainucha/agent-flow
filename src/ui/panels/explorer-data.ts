// What the left sidebar lists, shared by the full sidebar and its collapsed icon rail.
import { useMemo, useState } from 'react'
import type { AccountRecord, FlowState, RunRecord, TaskRecord } from '../../shared/model.ts'
import type { IconName } from '../components/Icon.tsx'
import { useNow } from '../components/primitives.tsx'
import { matchesWords } from '../graph/agent-facts.ts'
import { agentGroups, type AgentGroups } from '../graph/agent-groups.ts'
import { visibleTasks } from '../graph/visibility.ts'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import { isSectionClosed, type ViewStore } from '../state/view-store.ts'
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
  return useMemo(() => {
    const found = (...names: (string | null)[]) => matchesWords(names.join('\n').toLowerCase(), filters.search.trim())
    return {
      projects: projects.filter((p) => found(p.name)),
      runs: Object.values(state.runs).filter((run) => found(run.objective)).sort((a, b) => Number(b.state === 'active') - Number(a.state === 'active') || (b.startedAt ?? 0) - (a.startedAt ?? 0)),
      tasks: visibleTasks(state, filters).filter((task) => found(task.displayName, task.title)),
      accounts: Object.values(state.accounts),
      models: modelsInUse(state, filters.runId)
    }
  }, [projects, state, filters])
}

/** Which sections are open. A search opens what it finds; a section folded during one is folded for that search only. */
export function useSectionFolds(): (id: SectionId) => { open: boolean; onOpen: (open: boolean) => void } {
  const { viewStore } = useApp()
  const { panels, filters } = useViewState()
  const search = filters.search.trim()
  const [folded, setFolded] = useState<{ search: string; ids: SectionId[] }>({ search: '', ids: [] })
  if (!search) return (id) => ({ open: !isSectionClosed(panels, id), onOpen: (open) => viewStore.setPanels({ closedSections: { ...viewStore.get().panels.closedSections, [id]: !open } }) })
  const ids = folded.search === search ? folded.ids : []
  return (id) => ({ open: !ids.includes(id), onOpen: (open) => setFolded({ search, ids: open ? ids.filter((x) => x !== id) : [...ids, id] }) })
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

/** Opens the saved runs: in the bottom panel, or in a view of their own where there is one column. */
export function showHistory(viewStore: ViewStore, compact: boolean): void {
  viewStore.set((s) => (compact ? { bottomTab: 'history', compactView: 'activity', selectedId: null } : { bottomTab: 'history', panels: { ...s.panels, bottom: true } }))
}

/** Opens the sidebar on one section, with the keyboard on its header. */
export function openSection(viewStore: ViewStore, id: SectionId): void {
  viewStore.set((s) => ({ compactView: 'agents', panels: { ...s.panels, left: true, closedSections: { ...s.panels.closedSections, [id]: false } } }))
  requestAnimationFrame(() => {
    const section = document.getElementById(`af-section-${id}`)
    section?.scrollIntoView({ block: 'start' })
    section?.querySelector('button')?.focus({ preventScroll: true })
  })
}
