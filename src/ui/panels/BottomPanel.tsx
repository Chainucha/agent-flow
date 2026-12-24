// Bottom panel: the live timeline, agent messages, errors, and run history. Closed, it is one bar
// with the tabs. In the compact layout it is a view of its own (`whole`), which has nothing to close. While someone reads a list it stands still, and new rows wait behind a button.
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { FlowEvent } from '../../shared/events.ts'
import type { MessageRecord } from '../../shared/model.ts'
import { Icon } from '../components/Icon.tsx'
import { Button, Tabs, useNow } from '../components/primitives.tsx'
import { Segmented } from '../components/ui/Controls.tsx'
import { ScrollArea } from '../components/ui/ScrollArea.tsx'
import { entryMatches, timelineEntries } from '../graph/timeline-groups.ts'
import { errorEvents, newErrors } from '../graph/open-errors.ts'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import type { ViewState } from '../state/view-store.ts'
import { History } from './bottom/History.tsx'
import { LoadingRows, PAGE } from './bottom/ListParts.tsx'
import { messageRows, Messages } from './bottom/Messages.tsx'
import { Errors, Timeline } from './bottom/Timeline.tsx'

type Tab = ViewState['bottomTab']
const TAB_LABEL: Record<Tab, string> = { timeline: 'Timeline', messages: 'Messages', errors: 'Errors', history: 'History' }
const PANEL_ID = 'af-bottom-list'

/** Where the person is in the list on screen. Another tab, run or replay is another list, so it starts over. */
type Reading = { list: string; query: string; limit: number; opened: Record<string, number>; scrolled: boolean; keyboard: boolean }
const startOf = (list: string, query = ''): Reading => ({ list, query, limit: PAGE, opened: {}, scrolled: false, keyboard: false })

export function BottomPanel({ whole }: { whole: boolean }) {
  const { viewStore } = useApp()
  const live = useFlowView()
  const view = useViewState()
  const { bottomTab: tab, filters: { runId }, panels } = view
  const open = whole || panels.bottom
  const now = useNow(true, 30_000)

  const list = !open ? 'closed' : tab === 'history' ? tab : `${tab} ${runId} ${live.replay?.runId ?? ''}`
  const [stored, setReading] = useState(() => startOf(list))
  const reading = stored.list === list ? stored : startOf(list)
  if (reading !== stored) setReading(reading)
  const update = (change: Partial<Reading>) => setReading((r) => ({ ...r, ...change }))
  const [resultsOnly, setResultsOnly] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)

  /** Live rows would move the list under someone who scrolled, paged, opened a row, or is in it by keyboard. History has none. */
  const inReading = open && tab !== 'history' && live.mode === 'live' && (reading.scrolled || reading.keyboard || reading.limit > PAGE || Object.values(reading.opened).some(Boolean))
  const [kept, setKept] = useState<{ list: string; flow: typeof live; now: number } | null>(null)
  const held = inReading && kept?.list === list ? kept : null
  if (inReading && !held) setKept({ list, flow: live, now })
  else if (!inReading && kept) setKept(null)
  const shown = held ?? { flow: live, now }

  // Events without a run (standalone agents) stay visible next to a chosen run; messages always have one.
  const inRun = (events: FlowEvent[]): FlowEvent[] => (runId === 'all' ? events : events.filter((event) => event.runId === runId || !event.runId))
  const eventsIn = (flow: typeof live): FlowEvent[] => inRun(flow.events)
  const errorsIn = (at: { flow: typeof live; now: number }): FlowEvent[] => inRun(errorEvents(at.flow.events, at.flow.state, at.flow.mode === 'live' ? at.now : null))
  const messagesIn = (flow: typeof live): MessageRecord[] => (runId === 'all' ? flow.state.messages : flow.state.messages.filter((message) => message.runId === runId))
  const errors = errorsIn({ flow: live, now })
  const waiting = held ? countNew() : 0

  /** What would be added to the list on screen if it moved on to now. */
  function countNew(): number {
    if (tab === 'messages') {
      const seen = new Set(shown.flow.state.messages.map((message) => message.id))
      return messageRows(messagesIn(live).filter((message) => !seen.has(message.id)), live.state, reading.query).length
    }
    const seen = new Set(shown.flow.events.map((event) => event.id))
    const added = tab === 'errors' ? newErrors(errors, errorsIn(shown), live.state) : eventsIn(live).filter((event) => !seen.has(event.id))
    return timelineEntries(added, live.state).filter((entry) => (tab === 'errors' || !resultsOnly || entry.result) && entryMatches(entry, reading.query)).length
  }

  /** Back to the top of the list as it is now. */
  const restart = (query = reading.query) => {
    setReading(startOf(list, query))
    setKept(null)
    body.current?.scrollTo({ top: 0 })
  }
  const showNew = () => {
    // The button that had focus goes away: draw the new list first, then go to its first row.
    flushSync(() => restart())
    body.current?.querySelector<HTMLElement>('[data-row]')?.focus({ preventScroll: true })
  }
  const clearFilter = () => {
    setResultsOnly(false)
    restart('')
    field.current?.focus()
  }
  const listProps = { query: reading.query, onClearFilter: clearFilter, limit: reading.limit, onMore: () => update({ limit: reading.limit + PAGE }) }
  const openProps = { opened: reading.opened, onOpen: (key: string, rows: number) => setReading((r) => ({ ...r, opened: { ...r.opened, [key]: rows } })) }

  return (
    <>
      <div className="af-bottom-bar">
        <Tabs
          label="What happened"
          panelId={open ? PANEL_ID : undefined}
          value={open ? tab : null}
          onChange={(bottomTab) => viewStore.set((s) => ({ bottomTab, panels: whole ? s.panels : { ...s.panels, bottom: true } }))}
          tabs={[
            { id: 'timeline', label: TAB_LABEL.timeline },
            { id: 'messages', label: TAB_LABEL.messages, badge: messagesIn(live).length || undefined },
            { id: 'errors', label: TAB_LABEL.errors, badge: errors.length || undefined },
            { id: 'history', label: TAB_LABEL.history }
          ]}
        />
        {open ? (
          <div className="af-bottom-tools">
            <div className="af-search">
              <Icon name="search" size={13} />
              <input ref={field} type="search" className="af-input" placeholder={`Filter ${TAB_LABEL[tab].toLowerCase()}`} aria-label={`Filter ${TAB_LABEL[tab].toLowerCase()}`} value={reading.query} onChange={(e) => restart(e.target.value)} />
            </div>
            {tab === 'timeline' ? (
              <Segmented
                ariaLabel="Which changes"
                value={resultsOnly ? 'results' : 'all'}
                onChange={(value) => {
                  setResultsOnly(value === 'results')
                  restart()
                }}
                options={[
                  { value: 'all', label: 'All changes' },
                  { value: 'results', label: 'Results only', title: 'Finished, failed, blocked, and review and test results' }
                ]}
              />
            ) : null}
            {waiting ? (
              <Button size="sm" variant="primary" icon="arrowUp" title="Show what happened since you started reading" onClick={showNew}>
                {waiting} new
              </Button>
            ) : null}
          </div>
        ) : null}
        {whole ? null : <Button size="sm" iconOnly variant="ghost" icon="down" className="af-bottom-toggle" title={open ? 'Close panel' : 'Open panel'} onClick={() => viewStore.setPanels({ bottom: !open })} />}
      </div>
      {open ? (
        <div
          key={list}
          id={PANEL_ID}
          role="tabpanel"
          aria-label={TAB_LABEL[tab]}
          className="af-bottom-body"
          onScrollCapture={() => {
            const scrolled = (body.current?.scrollTop ?? 0) > 0
            if (scrolled !== reading.scrolled) update({ scrolled })
          }}
          onFocus={(e) => update({ keyboard: e.target.matches(':focus-visible') })}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) update({ keyboard: false })
          }}
        >
          <ScrollArea ref={body} className="af-scroll">
            {tab === 'history' ? (
              <History {...listProps} />
            ) : !live.loaded ? (
              <LoadingRows label="Connecting to Orca…" />
            ) : tab === 'messages' ? (
              <Messages {...listProps} {...openProps} state={shown.flow.state} messages={messagesIn(shown.flow)} />
            ) : tab === 'errors' ? (
              <Errors {...listProps} flow={{ events: errorsIn(shown), state: shown.flow.state }} now={shown.now} />
            ) : (
              <Timeline {...listProps} {...openProps} flow={{ events: eventsIn(shown.flow), state: shown.flow.state }} now={shown.now} held={held !== null} resultsOnly={resultsOnly} />
            )}
          </ScrollArea>
        </div>
      ) : null}
    </>
  )
}
