// Dispatched workers on the board, from what Orca's command line reports to the cards a person sees.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { AgentsAdapter } from '../src/worker/adapters/agents-adapter.ts'
import { OrchestrationAdapter } from '../src/worker/adapters/orchestration-adapter.ts'
import { buildRawGraph } from '../src/ui/graph/build-graph.ts'
import { finishedAgents } from '../src/ui/graph/finished.ts'
import { defaultView } from '../src/ui/state/view-store.ts'
import { makeContext } from './helpers/fake-context.ts'
import { RAW_TASK, WORKER_SHOW } from './helpers/fixtures.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

type Row = { state: string; liveness?: string; outcome?: string }
/** What `orca orchestration dispatch` leaves in worker-list: Orca cannot check on that terminal. */
const UNSUPERVISED: Row = { state: 'unsupervised', liveness: 'unverifiable', outcome: 'pending' }

/** One run and its workers, each on a task of its own. `rows` and `tasks` may change between polls. */
function orca(...rows: Row[]) {
  const tasks = rows.map((_, i) => ({ ...RAW_TASK, id: `task_${i}`, task_title: `Build ${i}`, display_name: null, status: 'dispatched', result: null as string | null, completed_at: null as string | null }))
  const completedAt: (string | null)[] = rows.map(() => null)
  const fake = makeContext({
    cli: {
      'orchestration run-list': { runs: [{ id: 'run_1', objective: 'Ship' }] },
      'orchestration task-list': () => ({ ok: true, result: { tasks: structuredClone(tasks) } }),
      'orchestration worker-list': () => ({ ok: true, result: { workers: rows.map((row, i) => ({ ...row, dispatchId: `ctx_${i}`, taskId: `task_${i}`, terminal: `term_${i}`, workspace: 'repo::/fx/shop', host: 'local' })), nextCursor: null } }),
      'orchestration worker-show': (args: string[]) => {
        const i = Number(args[args.indexOf('--dispatch') + 1].slice('ctx_'.length))
        const dispatch = { ...WORKER_SHOW.dispatch, id: `ctx_${i}`, taskId: `task_${i}`, assigneeHandle: `term_${i}`, assigneePaneKey: `tab:${i}`, dispatchedAt: new Date(1_800_000_000_000).toISOString(), completedAt: completedAt[i] }
        return { ok: true, result: { ...WORKER_SHOW, dispatch, projection: { outcome: rows[i].outcome ?? 'pending' } } }
      },
      'orchestration inbox': { messages: [] },
      'orchestration gate-list': { gates: [] }
    }
  })
  const adapter = new OrchestrationAdapter(fake.ctx)
  const agents = new AgentsAdapter(fake.ctx)
  return {
    rows,
    tasks,
    completedAt,
    iso: () => new Date(fake.clock.now()).toISOString(),
    /** Orca's own status event for a worker's terminal. */
    status: (i: number, state: 'working' | 'blocked' | 'waiting' | 'done', outcome?: 'success' | 'cancellation') =>
      agents.onStatus({ workspaceId: null, paneKey: `tab:${i}`, state, receivedAt: fake.clock.now(), mainAgent: { state, outcome, stateStartedAt: fake.clock.now() } }),
    poll: () => adapter.poll(),
    agent: (i: number) => fake.ctx.store.read().agents[`dispatch:ctx_${i}`],
    /** Polls every minute, as the plugin keeps doing while nothing changes. */
    async wait(ms: number) {
      for (let passed = 0; passed < ms; passed += MIN) {
        fake.clock.advance(MIN)
        if (ms <= HOUR || passed + MIN >= ms) await adapter.poll()
      }
    },
    board() {
      const view = defaultView(false)
      view.filters = { ...view.filters, activeOnly: false }
      return buildRawGraph(fake.ctx.store.read(), [], view, fake.clock.now()).nodes.filter((node) => node.id !== 'lead:run_1').map((node) => (node.data.groupKind ? `${node.data.title}: ${node.data.subtitle}` : node.data.title)).sort()
    },
    finished: () => Object.fromEntries([...finishedAgents(fake.ctx.store.read(), fake.clock.now())].map(([id, info]) => [id, info.outcome])),
    endTask(i: number, status: 'completed' | 'failed') {
      Object.assign(tasks[i], { status, completed_at: this.iso(), result: JSON.stringify({ outcome: status === 'completed' ? 'succeeded' : 'failed' }) })
    }
  }
}

describe('a worker whose task is open stays on the board for three quiet days, then counts as ended', () => {
  const quiet: [string, Row][] = [
    ['unsupervised', UNSUPERVISED],
    ['running, but Orca cannot check on it', { state: 'running', liveness: 'unverifiable' }],
    ['blocked, but Orca cannot check on it', { state: 'blocked', liveness: 'unverifiable' }],
    ['ready, but Orca cannot check on it', { state: 'ready', liveness: 'unverifiable' }],
    ['in a state this version does not know', { state: 'start_unknown', liveness: 'unverifiable' }]
  ]
  for (const [name, row] of quiet) {
    it(name, async () => {
      const run = orca({ ...row }, { ...row })
      await run.poll()
      await run.wait(10 * MIN)
      assert.deepEqual(run.board(), ['Build 0', 'Build 1'])
      await run.wait(3 * DAY - 15 * MIN)
      assert.deepEqual(run.board(), ['Build 0', 'Build 1'])
      await run.wait(10 * MIN)
      assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'ended', 'dispatch:ctx_1': 'ended' })
    })
  }

  it('after a reply or a stopped turn: Orca says "done" for those too, and the worker has not reported', async () => {
    const run = orca({ state: 'running', liveness: 'alive' }, { ...UNSUPERVISED })
    await run.poll()
    run.status(0, 'done', 'success')
    run.status(1, 'done', 'cancellation')
    await run.wait(2 * DAY)
    assert.deepEqual(run.finished(), {})
    await run.wait(DAY)
    assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'ended', 'dispatch:ctx_1': 'ended' }, 'neither ever reported')
  })

  it('counts the three days from its last change, and never while it is live', async () => {
    const run = orca({ ...UNSUPERVISED }, { ...UNSUPERVISED })
    await run.poll()
    await run.wait(2 * DAY)
    run.status(0, 'working')
    run.status(1, 'done', 'success')
    await run.wait(2 * DAY)
    assert.deepEqual(run.finished(), {})
    await run.wait(DAY)
    assert.deepEqual(run.finished(), { 'dispatch:ctx_1': 'ended' })
  })
})

describe('a worker folds once its work is over', () => {
  it('an unsupervised worker that succeeded reads as done', async () => {
    const run = orca({ ...UNSUPERVISED }, { ...UNSUPERVISED }, { ...UNSUPERVISED })
    await run.poll()
    await run.wait(10 * MIN)
    for (const i of [0, 1]) {
      run.rows[i].outcome = 'succeeded'
      run.completedAt[i] = run.iso()
      run.endTask(i, 'completed')
    }
    await run.poll()
    assert.deepEqual(run.board(), ['Build 0', 'Build 1', 'Build 2'], 'five minutes to read the last reply')
    await run.wait(5 * MIN)
    assert.deepEqual(run.board(), ['Build 2', 'Finished (2): 2 done'])
  })

  it('without any word from Orca about the worker, its ended task is enough', async () => {
    const run = orca({ state: 'unsupervised', liveness: 'unverifiable' }, { state: 'running', liveness: 'unverifiable' })
    await run.poll()
    await run.wait(HOUR)
    run.endTask(0, 'completed')
    run.endTask(1, 'completed')
    await run.poll()
    assert.deepEqual(run.finished(), {}, 'five minutes from the end of the task')
    await run.wait(5 * MIN)
    assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'ended', 'dispatch:ctx_1': 'ended' })
  })

  it('a stopped worker folds although its task stays open for another attempt', async () => {
    const run = orca({ state: 'running', liveness: 'alive' }, { ...UNSUPERVISED })
    await run.poll()
    run.rows[0] = { state: 'stopped', liveness: 'exited' }
    run.tasks[0].status = 'blocked'
    await run.wait(6 * MIN)
    assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'stopped' })
  })
})

it('a worker whose process is gone folds, although it never reported', async () => {
  const run = orca({ state: 'running', liveness: 'exited' }, { ...UNSUPERVISED })
  await run.poll()
  await run.wait(6 * MIN)
  assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'ended' })
})

describe('a worker whose process dies after Orca last reported it working or blocked', () => {
  for (const state of ['working', 'blocked'] as const) {
    it(`${state}: stops counting as live at once, and folds five minutes later`, async () => {
      const run = orca({ state: 'running', liveness: 'alive' }, { ...UNSUPERVISED })
      await run.poll()
      run.status(0, state)
      await run.wait(HOUR)
      assert.equal(run.agent(0).live, true)
      run.rows[0] = { state: 'running', liveness: 'exited' }
      await run.poll()
      assert.equal(run.agent(0).live, false)
      assert.deepEqual(run.finished(), {}, 'it was there a moment ago')
      await run.wait(5 * MIN)
      assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'ended' })
    })
  }
})

describe('a worker that fails after hours of work, when Orca gives no end time', () => {
  const failures: [string, Row, Row][] = [
    ['supervised', { state: 'running', liveness: 'alive' }, { state: 'failed', liveness: 'exited' }],
    ['unsupervised', { ...UNSUPERVISED }, { ...UNSUPERVISED, outcome: 'failed' }]
  ]
  for (const [name, working, failed] of failures) {
    it(`${name}: waits two hours for the person, counted from the failure`, async () => {
      const run = orca({ ...working }, { ...UNSUPERVISED })
      await run.poll()
      if (name === 'supervised') run.status(0, 'working')
      await run.wait(3 * HOUR)
      run.rows[0] = failed
      await run.poll()
      assert.deepEqual(run.finished(), {})
      await run.wait(HOUR)
      assert.deepEqual(run.finished(), {})
      await run.wait(HOUR + MIN)
      assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'failed' })
    })
  }
})

it('a failure an unsupervised worker reported still waits for the person after the worker ends its turn', async () => {
  const run = orca({ ...UNSUPERVISED }, { ...UNSUPERVISED })
  await run.poll()
  run.status(0, 'working')
  await run.wait(10 * MIN)
  run.rows[0].outcome = 'failed'
  await run.poll()
  run.status(0, 'done', 'success')
  await run.wait(HOUR)
  assert.deepEqual(run.finished(), {})
  await run.wait(HOUR + MIN)
  assert.deepEqual(run.finished(), { 'dispatch:ctx_0': 'failed' })
})

describe('an unsupervised terminal that goes on after its dispatch ended', () => {
  it('stays on the board while Orca reports it working', async () => {
    const run = orca({ ...UNSUPERVISED }, { ...UNSUPERVISED })
    await run.poll()
    run.rows[0].outcome = 'succeeded'
    run.endTask(0, 'completed')
    await run.poll()
    run.status(0, 'working')
    await run.wait(10 * MIN)
    assert.deepEqual(run.finished(), {})
  })
})
