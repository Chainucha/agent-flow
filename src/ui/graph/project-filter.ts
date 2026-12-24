import type { FlowState } from '../../shared/model.ts'
import type { ViewState } from '../state/view-store.ts'
import { buildRawGraph } from './build-graph.ts'
import { assignProjects, type Assignment } from './group-projects.ts'
import type { BoardOptions } from './members.ts'
import type { Graph } from './types.ts'

/** Keeps one project's nodes (and the edges between them); 'all' keeps everything. */
export function filterByProject(graph: Graph, assignment: Assignment, projectKey: string): Graph {
  if (projectKey === 'all') return graph
  const nodes = graph.nodes.filter((n) => assignment.get(n.id)?.key === projectKey)
  const ids = new Set(nodes.map((n) => n.id))
  return { nodes, edges: graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) }
}

/** For an empty board: true when "Active" is what hides the cards, so the chosen run and project have some under "All". */
export function hiddenByActive(state: FlowState, view: ViewState, now: number, options: BoardOptions = {}): boolean {
  if (!view.filters.activeOnly) return false
  const graph = buildRawGraph(state, [], { ...view, filters: { ...view.filters, activeOnly: false } }, now, options)
  return filterByProject(graph, assignProjects(graph, state), view.filters.projectKey).nodes.length > 0
}
