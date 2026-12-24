// Presentation state only (never runtime truth): view mode, selection, filters, panels and node
// positions. Persisted per surface: the .agentflow document in the canvas editor, localStorage
// elsewhere. Switching views never touches agents or the worker.

export type ViewMode = 'hierarchy' | 'workflow'

/** `left: false` shows the sidebar as a narrow icon rail, `bottom: false` the bottom panel as its tab bar. `closedSections`: sidebar sections folded shut. */
export type PanelState = { left: boolean; right: boolean; bottom: boolean; leftWidth: number; rightWidth: number; bottomHeight: number; closedSections?: Record<string, boolean> }

/** Sections of the sidebar that start folded. Saved files from older versions also hold ids that no longer exist; nothing reads those. */
const CLOSED_AT_FIRST = new Set(['finished', 'projects', 'runs', 'tasks', 'resources'])
export function isSectionClosed(panels: Pick<PanelState, 'closedSections'>, id: string): boolean {
  return panels.closedSections?.[id] ?? CLOSED_AT_FIRST.has(id)
}

export type Filters = {
  search: string
  runId: string | 'all'
  showFinished: boolean
  showIdle: boolean
  showToolCalls: boolean
  /** Default view: only agents with live evidence that are working, waiting or blocked. */
  activeOnly: boolean
  /** One project box, or all of them. */
  projectKey: string | 'all'
}

export type ViewState = {
  mode: ViewMode
  selectedId: string | null
  collapsed: Record<string, boolean>
  filters: Filters
  panels: PanelState
  bottomTab: 'timeline' | 'messages' | 'errors' | 'history'
  /** Saved node positions per layout (see layoutKey): flat and project-grouped layouts differ. */
  positions: Record<string, Record<string, { x: number; y: number }>>
  layoutRevision: number
  /** Group agents into a box per project (default). */
  groupByProject: boolean
  /** Sizes the person gave project boxes by resizing them. */
  boxSizes: Record<string, { width: number; height: number }>
  /** What the compact layout shows: the agents as a list, the canvas, or what happened (the bottom panel of a wide window). */
  compactView: 'agents' | 'board' | 'activity'
  /** Shortcuts of one letter or number work. */
  singleKeys: boolean
}

const COMPACT_VIEWS: ViewState['compactView'][] = ['agents', 'board', 'activity']

export type PersistedView = Pick<ViewState, 'mode' | 'collapsed' | 'filters' | 'panels' | 'positions' | 'groupByProject' | 'boxSizes' | 'compactView'> & {
  /** Written only when off, so a file from an older version stays as it was. */
  singleKeys?: false
}

/** Positions are saved per view mode and per grouping, since box-relative and flat coordinates differ. */
export function layoutKey(view: Pick<ViewState, 'mode' | 'groupByProject'>): string {
  return view.groupByProject ? `${view.mode}:projects` : view.mode
}

export type ViewPersistence = {
  load(): Promise<Partial<PersistedView> | null>
  save(view: PersistedView): void
}

export function defaultView(compact: boolean): ViewState {
  return {
    mode: 'hierarchy',
    selectedId: null,
    collapsed: {},
    filters: { search: '', runId: 'all', showFinished: true, showIdle: true, showToolCalls: false, activeOnly: true, projectKey: 'all' },
    panels: { left: !compact, right: !compact, bottom: false, leftWidth: 260, rightWidth: 380, bottomHeight: 220, closedSections: {} },
    bottomTab: 'timeline',
    positions: {},
    layoutRevision: 0,
    groupByProject: true,
    boxSizes: {},
    // One card fills Orca's side panel; a list answers "who needs me?" there.
    compactView: compact ? 'agents' : 'board',
    singleKeys: true
  }
}

export class ViewStore {
  private state: ViewState
  private listeners = new Set<() => void>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    compact: boolean,
    private readonly persistence: ViewPersistence | null
  ) {
    this.state = defaultView(compact)
  }

  async hydrate(): Promise<void> {
    const saved = await this.persistence?.load().catch(() => null)
    if (!saved) return
    this.state = {
      ...this.state,
      ...(saved.mode === 'hierarchy' || saved.mode === 'workflow' ? { mode: saved.mode } : {}),
      collapsed: saved.collapsed ?? this.state.collapsed,
      // Not the search: a word forgotten since yesterday would make the board look empty.
      filters: { ...this.state.filters, ...(saved.filters ?? {}), search: '' },
      panels: { ...this.state.panels, ...(saved.panels ?? {}) },
      positions: saved.positions ?? {},
      groupByProject: saved.groupByProject ?? this.state.groupByProject,
      boxSizes: saved.boxSizes ?? {},
      singleKeys: saved.singleKeys ?? true,
      ...(COMPACT_VIEWS.includes(saved.compactView!) ? { compactView: saved.compactView } : {})
    }
    this.emit()
  }

  get = (): ViewState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  set(partial: Partial<ViewState> | ((state: ViewState) => Partial<ViewState>)): void {
    const next = typeof partial === 'function' ? partial(this.state) : partial
    this.state = { ...this.state, ...next }
    this.emit()
    this.scheduleSave()
  }

  setFilters(partial: Partial<Filters>): void {
    this.set((s) => ({ filters: { ...s.filters, ...partial } }))
  }

  setPanels(partial: Partial<PanelState>): void {
    this.set((s) => ({ panels: { ...s.panels, ...partial } }))
  }

  /** `current` is what the node shows now (it may come from a default, not an explicit choice). */
  toggleCollapsed(id: string, current?: boolean): void {
    this.set((s) => ({ collapsed: { ...s.collapsed, [id]: !(current ?? s.collapsed[id] ?? false) } }))
  }

  savePositions(key: string, positions: Record<string, { x: number; y: number }>): void {
    this.set((s) => ({ positions: { ...s.positions, [key]: { ...(s.positions[key] ?? {}), ...positions } } }))
  }

  saveBoxSize(projectKey: string, size: { width: number; height: number }): void {
    this.set((s) => ({ boxSizes: { ...s.boxSizes, [projectKey]: size } }))
  }

  /** Auto-layout: forget manual positions and box sizes for the current view. Returns what puts them back, or null when there were none. */
  resetLayout(): (() => void) | null {
    const key = layoutKey(this.state)
    const before = this.state.positions[key] ?? {}
    const sizes = this.state.groupByProject ? this.state.boxSizes : {}
    const moved = Object.keys(before).length > 0
    const sized = Object.keys(sizes).length > 0
    const apply = (cards: typeof before, boxSizes: typeof sizes) =>
      this.set((s) => ({ ...(moved ? { positions: { ...s.positions, [key]: cards } } : {}), ...(sized ? { boxSizes } : {}), layoutRevision: s.layoutRevision + 1 }))
    apply({}, {})
    return moved || sized ? () => apply(before, sizes) : null
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }

  private scheduleSave(): void {
    if (!this.persistence) return
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      const { mode, collapsed, filters, panels, positions, groupByProject, boxSizes, compactView, singleKeys } = this.state
      this.persistence!.save({ mode, collapsed, filters, panels, positions, groupByProject, boxSizes, compactView, ...(singleKeys ? {} : { singleKeys }) })
    }, 600)
  }
}

export function localStoragePersistence(key: string): ViewPersistence {
  return {
    async load() {
      try {
        const raw = localStorage.getItem(key)
        return raw ? (JSON.parse(raw) as Partial<PersistedView>) : null
      } catch {
        return null
      }
    },
    save(view) {
      try {
        localStorage.setItem(key, JSON.stringify(view))
      } catch {
        // storage unavailable: positions just are not remembered
      }
    }
  }
}
