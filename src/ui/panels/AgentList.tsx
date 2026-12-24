// Who needs the person, who is working, who waits, and who has finished, with one search over them.
// The board's sidebar shows it above its other sections; Orca's side panel shows it by itself.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon } from '../components/Icon.tsx'
import { ListRow } from '../components/ListRow.tsx'
import { useNested } from '../components/NestedRows.tsx'
import { Button, useNow } from '../components/primitives.tsx'
import type { AgentGroups, AgentRow, AttentionRow } from '../graph/agent-groups.ts'
import { roughDuration, STATUS_LABEL } from '../graph/status.ts'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import { requestFocus } from '../state/focus.ts'
import { isSectionClosed } from '../state/view-store.ts'
import { ATTENTION_ICON, ATTENTION_STATUS, openAttention } from './AttentionButton.tsx'
import { LoadingRows } from './bottom/ListParts.tsx'
import type { SectionId } from './explorer-data.ts'
import { FinishedList } from './FinishedList.tsx'
import { useProjectList } from './ProjectPicker.tsx'
import { RowList, Section, type SideRow } from './SidebarSection.tsx'

export function AgentSearch() {
  const { viewStore } = useApp()
  const { search } = useViewState().filters
  return (
    <div className="af-search">
      <Icon name="search" size={13} />
      <input className="af-input" type="search" placeholder="Find an agent" aria-label="Find an agent" value={search} onChange={(e) => viewStore.setFilters({ search: e.target.value })} />
    </div>
  )
}

/** For the scroll area around the list: a changed search starts at the top, where its best matches are. */
export function useTopOnSearch(): RefObject<HTMLDivElement | null> {
  const viewport = useRef<HTMLDivElement>(null)
  const search = useViewState().filters.search.trim()
  const shown = useRef(search)
  useLayoutEffect(() => {
    // A hidden list (the panel shows the board) cannot scroll; it does when it is back.
    if (shown.current === search || !viewport.current?.clientHeight) return
    shown.current = search
    viewport.current.scrollTop = 0
  })
  return viewport
}

/** Without `onHistory` the Finished section names the full board instead of linking to History. */
export function AgentSections({ groups, onHistory }: { groups: AgentGroups; onHistory?: () => void }) {
  const { viewStore } = useApp()
  const { loaded, state, mode } = useFlowView()
  const view = useViewState()
  const now = useNow(true, 30_000)
  const search = view.filters.search.trim()
  const { counts } = groups
  // A section folded during a search is folded for that search only.
  const [folded, setFolded] = useState<{ search: string; ids: SectionId[] }>({ search: '', ids: [] })
  const foldedNow = folded.search === search ? folded.ids : []
  const nested = useNested()

  if (!loaded) return <LoadingRows label="Loading agents…" rows={6} />
  if (!Object.keys(state.agents).length) return <p className="af-side-note alone">No agents yet. Start one in Orca and it shows up here.</p>

  const total = counts.attention + counts.working + counts.waiting + counts.finished
  // A replay holds one run, which the bar above the board names.
  const filter = (view.filters.runId !== 'all' && mode === 'live') || view.filters.projectKey !== 'all' ? <ActiveFilter /> : null
  if (search && !total)
    return (
      <>
        {filter}
        <div className="af-side-note alone">
          <p>No agents match “{search}”.</p>
          <Button size="sm" onClick={() => viewStore.setFilters({ search: '' })}>Clear search</Button>
          <MatchCount search={search} total={0} />
        </div>
      </>
    )

  const section = (id: keyof AgentGroups['counts'], list: ReactNode) => (
    <Section
      id={id}
      count={counts[id]}
      open={search ? !foldedNow.includes(id) : !isSectionClosed(view.panels, id)}
      onOpen={(open) => (search ? setFolded({ search, ids: open ? foldedNow.filter((x) => x !== id) : [...foldedNow, id] }) : viewStore.setPanels({ closedSections: { ...viewStore.get().panels.closedSections, [id]: !open } }))}
    >
      {list}
    </Section>
  )
  const open = (id: string) => viewStore.set((s) => ({ selectedId: id, panels: { ...s.panels, right: true } }))
  const openOnBoard = (id: string) => {
    open(id)
    requestFocus(id)
  }
  const agentRow = (row: AgentRow): SideRow => ({
    id: row.id,
    render: (control) => <LiveRow row={row} control={control} now={now} oneProject={view.filters.projectKey !== 'all'} current={view.selectedId === row.id} open={nested.isOpen(row.id)} onToggle={() => nested.toggle(row.id)} onOpen={() => openOnBoard(row.id)} />,
    under: row.subagents.map(agentRow)
  })
  const attentionRow = (row: AttentionRow): SideRow => ({ id: row.key, render: (control) => <NeedsYouRow row={row} control={control} now={now} current={view.selectedId === row.item.selectId} onOpen={() => openAttention(viewStore, row.item)} /> })

  return (
    <>
      {filter}
      <MatchCount search={search} total={total} />
      {groups.attention.length ? section('attention', <RowList section="attention" first={5} resetKey={search} rows={groups.attention.map(attentionRow)} />) : null}
      {groups.working.length || !search ? section('working', groups.working.length ? <RowList section="working" nested={nested} resetKey={search} rows={groups.working.map(agentRow)} /> : <p className="af-side-note">Nothing is running.</p>) : null}
      {groups.waiting.length ? section('waiting', <RowList section="waiting" nested={nested} first={5} resetKey={search} rows={groups.waiting.map(agentRow)} />) : null}
      {groups.finished.length || !search ? section('finished', <FinishedList items={groups.finished} query={search} onQuery={(next) => viewStore.setFilters({ search: next })} bundle onOpen={open} currentId={view.selectedId} onHistory={onHistory} />) : null}
    </>
  )
}

/** Names the chosen project and run. The toolbar may have no room for them, and the groups below would look empty for no reason. */
function ActiveFilter() {
  const { viewStore } = useApp()
  const { state } = useFlowView()
  const { runId, projectKey } = useViewState().filters
  const projects = useProjectList()
  const names = [
    projectKey === 'all' ? null : (projects.find((p) => p.key === projectKey)?.name ?? 'a project that is gone'),
    runId === 'all' ? null : (state.runs[runId]?.objective ?? 'a run that is gone')
  ]
  const text = `Only ${names.filter(Boolean).join(' · ')}`
  return (
    <div className="af-side-line af-side-filter">
      <span className="label" title={text}>
        {text}
      </span>
      <Button
        size="sm"
        aria-label="Show all projects and runs"
        onClick={() => {
          viewStore.setFilters({ runId: 'all', projectKey: 'all' })
          // This button leaves with the filter.
          requestAnimationFrame(() => document.querySelector<HTMLElement>('.af-side-section > h3 button')?.focus())
        }}
      >
        Show all
      </Button>
    </div>
  )
}

type Row<T> = { row: T; control: Parameters<SideRow['render']>[0]; now: number; current: boolean; onOpen: () => void }

function LiveRow({ row, now, oneProject, open, onToggle, ...rest }: Row<AgentRow> & { oneProject: boolean; open: boolean; onToggle: () => void }) {
  const { kind, project, model } = row.print
  const place = oneProject ? null : project
  const time = roughDuration(now - row.since)
  const word = row.status === 'running' ? 'Working' : STATUS_LABEL[row.status]
  const n = row.subagents.length
  const subagents = n ? `${n} subagent${n === 1 ? '' : 's'}` : null
  return (
    <ListRow
      {...rest}
      name={row.name}
      agentKind={row.agentKind}
      status={row.status}
      // With subagents to count there is no room for the model.
      detail={(n ? [kind, place] : [kind, place, model, row.effort]).filter(Boolean).join(' · ')}
      detailTitle={[kind, place, model, row.effort].filter(Boolean).join(' · ')}
      end={[subagents, time.text].filter(Boolean).join(' · ')}
      endTitle={`${word} for ${time.spoken}, since ${new Date(row.since).toLocaleString()}`}
      spoken={[word, place, model, row.effort, subagents, time.spoken]}
      nested={n ? { label: `Subagents of ${row.name}`, open, onToggle } : undefined}
    />
  )
}

function NeedsYouRow({ row, now, ...rest }: Row<AttentionRow>) {
  const { item } = row
  const time = item.since === null ? null : roughDuration(now - item.since)
  const status = ATTENTION_STATUS[item.kind]
  return (
    <ListRow
      {...rest}
      name={item.title}
      agentKind={row.agentKind}
      status={status}
      detail={
        <span className="af-list-reason" data-status={status}>
          <Icon name={ATTENTION_ICON[item.kind]} size={12} />
          <span>{item.detail}</span>
        </span>
      }
      detailTitle={item.detail}
      end={time?.text ?? ''}
      spoken={[item.detail, time?.spoken]}
    />
  )
}

/** Says how many agents a search found, once the person stops typing. */
function MatchCount({ search, total }: { search: string; total: number }) {
  const [said, setSaid] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSaid(search ? `${total || 'No'} agent${total === 1 ? ' matches' : 's match'}` : ''), 300)
    return () => clearTimeout(timer)
  }, [search, total])
  return (
    <div className="af-sr-only" role="status">
      {said}
    </div>
  )
}
