// Saved view settings from older versions must keep loading as the defaults change.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { documentPersistence } from '../src/ui/state/document-persistence.ts'
import { defaultView, isSectionClosed, ViewStore, type PersistedView } from '../src/ui/state/view-store.ts'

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

test('single-key shortcuts work until someone turns them off, which is kept', async () => {
  assert.deepEqual([(await open(null)).singleKeys, (await open(v03)).singleKeys, (await open({ ...v03, singleKeys: false })).singleKeys], [true, true, false])
})

test('the side panel starts on the list, a narrow browser window on the board, and a choice is kept', async () => {
  assert.equal((await open(null, true)).compactView, 'agents')
  assert.equal((await open(v03)).compactView, 'board')
  assert.equal((await open({ ...v03, compactView: 'board' }, true)).compactView, 'board')
  assert.equal((await open({ ...v03, compactView: 'activity' }, true)).compactView, 'activity')
  assert.equal((await open({ ...v03, compactView: 'timeline' }, true)).compactView, 'agents', 'a value from a newer version')
})

const arranged = {
  ...v03,
  positions: { 'hierarchy:projects': { a: { x: 1, y: 2 }, 'box:p': { x: 30, y: 40 } }, workflow: { a: { x: 5, y: 6 } } },
  boxSizes: { p: { width: 700, height: 500 } }
}
const layoutOf = (store: ViewStore) => ({ positions: store.get().positions, boxSizes: store.get().boxSizes })

async function storeWith(saved: unknown) {
  const store = new ViewStore(false, { load: async () => saved as Partial<PersistedView>, save: () => {} })
  await store.hydrate()
  return store
}

test('auto-layout clears this view, and its undo puts back exactly what was there', async () => {
  const store = await storeWith(arranged)
  const undo = store.resetLayout()
  assert.deepEqual(layoutOf(store), { positions: { 'hierarchy:projects': {}, workflow: { a: { x: 5, y: 6 } } }, boxSizes: {} })
  undo!()
  assert.deepEqual(layoutOf(store), { positions: arranged.positions, boxSizes: arranged.boxSizes })
})

test('undo restores the view that was cleared, also after switching to another', async () => {
  const store = await storeWith(arranged)
  const undo = store.resetLayout()
  store.set({ mode: 'workflow', groupByProject: false })
  store.savePositions('workflow', { b: { x: 9, y: 9 } })
  undo!()
  assert.deepEqual(layoutOf(store), { positions: { 'hierarchy:projects': arranged.positions['hierarchy:projects'], workflow: { a: { x: 5, y: 6 }, b: { x: 9, y: 9 } } }, boxSizes: arranged.boxSizes })
})

test('auto-layout has nothing to undo when nothing was moved, and changes nothing that is saved', async () => {
  const store = await storeWith(v03)
  assert.equal(store.resetLayout(), null)
  assert.deepEqual(layoutOf(store), { positions: {}, boxSizes: {} })
  const boxesOnly = await storeWith({ ...v03, boxSizes: arranged.boxSizes })
  boxesOnly.resetLayout()!()
  assert.deepEqual(layoutOf(boxesOnly), { positions: {}, boxSizes: arranged.boxSizes })
})

test('the flat view does not use box sizes, so its auto-layout keeps them', async () => {
  const store = await storeWith({ ...arranged, groupByProject: false })
  assert.equal(store.resetLayout(), null, 'nothing was moved in this view')
  assert.deepEqual(layoutOf(store), { positions: arranged.positions, boxSizes: arranged.boxSizes })
})

test('an .agentflow file saved after auto-layout is the same file again after undo', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const before = JSON.stringify({ agentFlow: 1, ...arranged, filters: defaultView(false).filters, panels: { ...defaultView(false).panels, ...arranged.panels }, compactView: 'board' }, null, 2) + '\n'
  let file = before
  type Session = { decode: (c: { text: string }) => unknown; encode: (v: unknown) => { text: string } }
  const host = globalThis as { orca?: unknown }
  host.orca = { document: { session: async ({ decode, encode }: Session) => { const s = { value: decode({ text: file }), change(next: unknown) { s.value = next; file = encode(next).text } }; return s } } }
  t.after(() => delete host.orca)
  const store = new ViewStore(false, await documentPersistence())
  await store.hydrate()
  const undo = store.resetLayout()
  t.mock.timers.tick(1000)
  assert.deepEqual(JSON.parse(file).boxSizes, {}, 'the cleared layout was saved')
  undo!()
  t.mock.timers.tick(1000)
  assert.equal(file, before)
})
