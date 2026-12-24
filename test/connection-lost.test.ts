import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { emptyState } from '../src/shared/model.ts'
import { FlowClient } from '../src/ui/state/flow-client.ts'
import type { Transport, TransportHandlers } from '../src/ui/transport/types.ts'

type Worker = 'up' | 'down' | 'hangs'
const MIN = 60_000

/** A worker the test can stop. Only the browser dashboard (`http`) has a stream that says how it is. */
function connect(kind: Transport['kind']) {
  let worker: Worker = 'up'
  let handlers!: TransportHandlers
  let snapshots = 0
  const answer = async <T,>(value: T): Promise<T> => {
    if (worker === 'hangs') return new Promise(() => undefined)
    if (worker === 'down') throw new Error('The plugin does not answer.')
    return value
  }
  const transport: Transport = {
    kind,
    snapshot: async () => {
      snapshots++
      // Both real transports stop waiting by themselves.
      if (worker === 'hangs') return new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out')), 20_000))
      return answer({ state: emptyState(), events: [] })
    },
    command: () => answer({ ok: true as const, result: null }).catch(() => ({ ok: false as const, error: { code: 'offline', message: 'The plugin does not answer.' } })),
    subscribe: (given) => {
      handlers = given
      return () => undefined
    }
  }
  const client = new FlowClient(transport)
  return { client, stream: (status: Parameters<TransportHandlers['status']>[0]) => handlers.status(status), heartbeat: () => handlers.heard?.(), set: (state: Worker) => void (worker = state), snapshots: () => snapshots }
}

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
const show = (visibilityState: 'visible' | 'hidden') => {
  page.visibilityState = visibilityState
  page.dispatchEvent(new Event('visibilitychange'))
}
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}
const pass = async (ms: number) => {
  for (let left = ms; left > 0; left -= 1000) {
    mock.timers.tick(Math.min(left, 1000))
    await settle()
  }
}

describe('a lost connection', () => {
  let client: FlowClient | undefined
  const start = async (kind: Transport['kind'], worker: Worker = 'up') => {
    const made = connect(kind)
    made.set(worker)
    client = made.client
    client.start()
    await settle()
    return { ...made, client }
  }
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
    ;(globalThis as { document?: unknown }).document = page
    page.visibilityState = 'visible'
  })
  afterEach(() => {
    client?.stop()
    delete (globalThis as { document?: unknown }).document
    mock.timers.reset()
  })

  it('is nothing to tell before anything was shown', async () => {
    const { client, set } = await start('orca', 'down')
    assert.deepEqual([client.getView().status, client.getView().lost], ['offline', null])
    set('up')
    await pass(3000)
    assert.deepEqual([client.getView().status, client.getView().lost], ['live', null])
  })

  it('is noticed in Orca’s panel by an unanswered ping, and over when the worker answers again', async () => {
    const { client, set, snapshots } = await start('orca')
    set('down')
    show('visible')
    await settle()
    const { lost } = client.getView()
    assert.deepEqual(lost, { since: 1_000_000, noticedAt: 1_000_000 })
    const before = snapshots()
    show('visible')
    show('visible')
    await pass(12_000)
    assert.equal(client.getView().lost, lost, 'it stays the same loss')
    assert.ok(snapshots() - before <= 6, `one retry at a time, not ${snapshots() - before}`)
    set('up')
    await pass(3000)
    assert.deepEqual([client.getView().status, client.getView().lost, client.getView().error], ['live', null, null])
  })

  it('counts from the last sign of life, not from when somebody looked again', async () => {
    const { client, set } = await start('orca')
    await pass(MIN)
    show('hidden')
    set('down')
    await pass(60 * MIN)
    show('visible')
    await settle()
    assert.deepEqual(client.getView().lost, { since: 1_000_000 + MIN, noticedAt: 1_000_000 + 61 * MIN })
  })

  it('is noticed when the worker hangs with its connections open', async () => {
    const { client, set, stream } = await start('http')
    stream('live')
    set('hangs')
    await pass(MIN + 1000)
    assert.equal(client.getView().status, 'offline')
    assert.equal(client.getView().lost?.since, 1_000_000)
  })

  it('is not over with a fresh copy alone: without the stream, that is old the next second', async () => {
    const { client, set, stream, heartbeat } = await start('http')
    stream('live')
    await pass(15_000)
    heartbeat()
    set('down')
    stream('reconnecting')
    await pass(20_000)
    const { lost } = client.getView()
    assert.equal(lost?.since, 1_015_000)
    set('up')
    await pass(20_000)
    assert.deepEqual([client.getView().status, client.getView().error, client.getView().lost], ['reconnecting', null, lost])
    stream('live')
    assert.equal(client.getView().lost, null)
  })

  it('is not over with the stream alone while the copy fails', async () => {
    const { client, set, stream } = await start('http')
    stream('live')
    set('down')
    stream('reconnecting')
    void client.resync()
    await settle()
    const { lost } = client.getView()
    stream('live')
    await pass(2000)
    assert.ok(lost && client.getView().lost === lost)
  })
})
