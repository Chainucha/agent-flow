// Saved view settings from older versions must keep loading as the defaults change.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ViewStore, type PersistedView } from '../src/ui/state/view-store.ts'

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
