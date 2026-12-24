// Saved view settings from older versions must keep loading as the defaults change.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isSectionClosed, ViewStore, type PersistedView } from '../src/ui/state/view-store.ts'

async function open(saved: unknown, compact = false) {
  const store = new ViewStore(compact, { load: async () => saved as Partial<PersistedView> | null, save: () => {} })
  await store.hydrate()
  return store.get()
}
const v03 = { mode: 'hierarchy', collapsed: {}, filters: { search: '', runId: 'all' }, panels: { left: true, right: true, bottom: true, leftWidth: 260, rightWidth: 380, bottomHeight: 340, closedSections: {} }, positions: {}, groupByProject: true, boxSizes: {} }

test('the bottom panel starts closed for a new person', async () => {
  const { panels } = await open(null)
  assert.deepEqual([panels.bottom, panels.bottomHeight, panels.left, panels.right], [false, 220, true, true])
})

test('a panel someone left open stays open at its height', async () => {
  const { panels } = await open(v03)
  assert.deepEqual([panels.bottom, panels.bottomHeight], [true, 340])
})

test('a panel someone closed stays closed', async () => {
  assert.equal((await open({ ...v03, panels: { ...v03.panels, bottom: false } })).panels.bottom, false)
})

test('a file without panels gets the defaults', async () => {
  const { panels, mode } = await open({ mode: 'workflow' })
  assert.deepEqual([mode, panels.bottom, panels.leftWidth], ['workflow', false, 260])
})

test('the sidebar starts with the agents open and the rest folded, for a new person and for an older file', async () => {
  for (const saved of [null, v03, { ...v03, panels: undefined }, { mode: 'workflow' }]) {
    const { panels } = await open(saved)
    const open_ = ['attention', 'working', 'waiting', 'finished', 'projects', 'runs', 'tasks', 'resources'].filter((id) => !isSectionClosed(panels, id))
    assert.deepEqual(open_, ['attention', 'working', 'waiting'])
  }
})

test('a section someone opened or folded stays that way, and sections that are gone are ignored', async () => {
  const { panels } = await open({ ...v03, panels: { ...v03.panels, closedSections: { projects: false, tasks: true, agents: true, accounts: false } } })
  assert.deepEqual(['projects', 'tasks', 'working', 'resources'].map((id) => isSectionClosed(panels, id)), [false, true, false, true])
})

test('a search is not restored, the other filters are', async () => {
  const { filters } = await open({ ...v03, filters: { search: 'upload', runId: 'run_1', activeOnly: false } })
  assert.deepEqual([filters.search, filters.runId, filters.activeOnly], ['', 'run_1', false])
})

test('the side panel starts on the list, a narrow browser window on the board, and a choice is kept', async () => {
  assert.equal((await open(null, true)).compactView, 'agents')
  assert.equal((await open(v03)).compactView, 'board')
  assert.equal((await open({ ...v03, compactView: 'board' }, true)).compactView, 'board')
  assert.equal((await open({ ...v03, compactView: 'timeline' }, true)).compactView, 'agents', 'a value from a newer version')
})
