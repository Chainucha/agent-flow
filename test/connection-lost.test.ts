import assert from 'node:assert/strict'
import { describe, it, mock } from 'node:test'
import { emptyState } from '../src/shared/model.ts'
import { FlowClient } from '../src/ui/state/flow-client.ts'
import type { Transport } from '../src/ui/transport/types.ts'

/** Orca's panel: no news of its own about the connection, only answers and silence. */
function panel() {
  let up = true
  let ping: () => void = () => undefined
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const asked = { snapshots: 0 }
  const transport: Transport = {
    kind: 'orca',
    snapshot: async () => {
      asked.snapshots++
      if (!up) throw new Error('The plugin does not answer.')
      return { state: emptyState(), events: [] }
    },
    command: async () => (up ? { ok: true, result: null } : { ok: false, error: { code: 'offline', message: 'The plugin does not answer.' } }),
    subscribe: () => () => undefined
  }
  ping = () => doc.dispatchEvent(new Event('visibilitychange'))
  return { transport, doc, asked, ping: () => ping(), setUp: (value: boolean) => void (up = value) }
}
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }

describe('a lost connection', () => {
  it('is noticed in the panel by an unanswered ping, and over when the worker answers again', async () => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
    const { transport, doc, asked, ping, setUp } = panel()
    ;(globalThis as { document?: unknown }).document = doc
    const client = new FlowClient(transport)
    try {
      setUp(false)
      client.start()
      await settle()
      assert.equal(client.getView().lostAt, null, 'nothing was shown yet, so nothing is out of date')
      setUp(true)
      mock.timers.tick(3000)
      await settle()
      assert.deepEqual([client.getView().status, client.getView().lostAt], ['live', null])

      setUp(false)
      ping()
      await settle()
      const lostAt = client.getView().lostAt
      assert.equal(lostAt, Date.now())
      const before = asked.snapshots
      ping()
      ping()
      await settle()
      for (let i = 0; i < 4; i++) {
        mock.timers.tick(3000)
        await settle()
      }
      assert.equal(client.getView().lostAt, lostAt, 'the time it was lost stays')
      assert.ok(asked.snapshots - before <= 6, `one retry at a time, not ${asked.snapshots - before}`)

      setUp(true)
      mock.timers.tick(3000)
      await settle()
      assert.deepEqual([client.getView().status, client.getView().lostAt, client.getView().error], ['live', null, null])
    } finally {
      client.stop()
      delete (globalThis as { document?: unknown }).document
      mock.timers.reset()
    }
  })
})
