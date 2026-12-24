// Test data for the fixture walkthrough only. Every name says "[Test fixture]" so screenshots can
// never be mistaken for real runs; nothing here is shown by the real plugin.
import { ALL_COMMANDS } from '../../src/shared/commands.ts'
import { emptyState, type FlowState } from '../../src/shared/model.ts'
import type { FlowEvent, FlowEventKind } from '../../src/shared/events.ts'
import { makeAgent, makeEvent, makeMessage, makeRun, makeTask } from '../../test/helpers/fixtures.ts'

const MIN = 60_000
/** Stacked vowels and tone marks: shows at a glance when a row or a card clips Thai text. */
const THAI_TITLE = 'ปรับปรุงหน้าเข้าสู่ระบบให้รองรับภาษาไทยทุกขั้นตอน'

/** A small test image (blue 64×40 PNG) for the chat's image display. */
export const FIXTURE_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAoCAIAAADBrGu+AAAAS0lEQVR4nO3PQQ3AIADAQMAW7hDNeyJ4XJb0FLRznzv+bOmAVw1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oHxGHAgPBvAjlAAAAAElFTkSuQmCC'

export function fixtureState(now: number): FlowState {
  const state = emptyState()
  state.generatedAt = now
  state.seq = 1
  for (const kind of ALL_COMMANDS) state.capabilities.commands[kind] = { available: true, mode: 'direct', reason: null }
  Object.assign(state.capabilities, { cliAvailable: true, dashboardControls: true, hooks: true })
  state.runs.run_fx = makeRun('run_fx', { objective: '[Test fixture] Build the login page', state: 'active', startedAt: now - 42 * MIN, taskCount: 4 })
  state.worktrees.ws_fx = { id: 'ws_fx', name: 'Test workspace', path: '/fx/login', branch: 'fx/main', project: 'Test project', projectId: null, hostId: 'local', kind: 'worktree', status: null, terminalCount: 1, lastActivityAt: now, version: 1 }
  const account = { accountId: 'fx', label: 'Test account', provider: 'claude', source: 'config' as const }
  const worker = (id: string, task: string, extra: Parameters<typeof makeAgent>[1]) =>
    makeAgent(id, { role: 'worker', agent: 'claude', runId: 'run_fx', taskId: task, dispatchId: `d_${id}`, model: 'claude-sonnet-5-5', branch: `fx/${task}`, account, lastSeenAt: now, startedAt: now - 30 * MIN, ...extra })
  state.agents['lead:run_fx'] = makeAgent('lead:run_fx', { role: 'lead', agent: 'claude', title: '[Test fixture] Coordinator', runId: 'run_fx', live: true, state: 'working', account, tokens: 52_000, lastSeenAt: now })
  state.agents.w_done = worker('w_done', 't_ui', { title: 'Worker: UI', state: 'done', live: false, tokens: 180_000, parentId: 'lead:run_fx' })
  state.agents.w_fail = worker('w_fail', 't_tests', { title: 'Worker: tests', state: 'failed', live: false, tokens: 95_000, parentId: 'lead:run_fx', failureCount: 1, stateSince: now - 8 * MIN })
  state.agents.w_live = worker('w_live', 't_api', { title: 'Worker: API', state: 'working', live: true, tokens: 240_000, parentId: 'lead:run_fx', terminalId: 'term_fx', stateSince: now - 5 * MIN })
  state.agents.w_block = worker('w_block', 't_docs', { title: 'Worker: docs', state: 'blocked', live: true, terminalId: 'term_fx_docs', tokens: 12_000, parentId: 'lead:run_fx', stateSince: now - 3 * MIN })
  state.tasks.t_ui = makeTask('t_ui', { runId: 'run_fx', title: 'Build login form', state: 'DONE', orcaStatus: 'completed', assigneeAgentId: 'w_done', createdAt: now - 40 * MIN, completedAt: now - 20 * MIN })
  state.tasks.t_tests = makeTask('t_tests', { runId: 'run_fx', title: 'Write login tests', state: 'FAILED', orcaStatus: 'failed', assigneeAgentId: 'w_fail', deps: ['t_ui'], createdAt: now - 19 * MIN, completedAt: now - 8 * MIN, result: { outcome: 'failed', message: '2 of 14 tests fail\nThe login form has no error message for a wrong password, so “shows an error” and “keeps the email” cannot pass.', filesModified: ['test/login.test.ts'], raw: null } })
  state.tasks.t_api = makeTask('t_api', { runId: 'run_fx', title: 'Session API', state: 'RUNNING', orcaStatus: 'dispatched', assigneeAgentId: 'w_live', createdAt: now - 30 * MIN })
  state.tasks.t_docs = makeTask('t_docs', { runId: 'run_fx', title: 'Update docs', state: 'BLOCKED', orcaStatus: 'blocked', assigneeAgentId: 'w_block', deps: ['t_api'], createdAt: now - 6 * MIN })
  state.toolCalls.push(
    { id: 'call_1', agentId: 'w_live', terminalId: 'term_fx', tool: 'Read', summary: 'src/login/session.ts', at: now - 4 * MIN, phase: 'finished' },
    { id: 'call_2', agentId: 'w_live', terminalId: 'term_fx', tool: 'Bash', summary: 'npm test -- session', at: now - MIN, phase: 'started' }
  )
  state.messages.push(makeMessage('msg_fx', { runId: 'run_fx', fromAgentId: 'w_live', toAgentId: 'lead:run_fx', type: 'question', subject: 'Where do sessions live?', body: 'I can keep them in memory or in the database.\nMemory is simpler, but a restart signs everyone out.', taskId: 't_api', createdAt: now - 2 * MIN }))
  // A Claude Workflow run under the live worker: four Review subagents, then two Verify ones (one group card).
  for (const [i, phase] of ['Review', 'Review', 'Review', 'Review', 'Verify', 'Verify'].entries()) {
    const id = `sub_wf_${i + 1}`
    state.agents[id] = makeAgent(id, { role: 'subagent', agent: 'claude', parentId: 'w_live', runId: 'run_fx', title: `[Test fixture] ${phase}: step ${i + 1}`, subagentType: 'general-purpose', workflowId: 'wf_fixture01', workflowPhase: phase, spawnDepth: 1, live: true, state: 'working', lastSeenAt: now, startedAt: now - (6 - i) * MIN, stateSince: now - (6 - i) * MIN })
  }
  return state
}

/** An earlier saved run with the same task names, for the compare view. */
export function fixtureHistory(now: number) {
  const current = fixtureState(now)
  const older = {
    run: makeRun('run_fx_old', { objective: '[Test fixture] Build the login page (yesterday)', state: 'completed', startedAt: now - 26 * 60 * MIN, endedAt: now - 25 * 60 * MIN, taskCount: 3 }),
    tasks: [
      makeTask('o_ui', { runId: 'run_fx_old', title: 'Build login form', state: 'FAILED', createdAt: 0, completedAt: 8 * MIN }),
      makeTask('o_tests', { runId: 'run_fx_old', title: 'Write login tests', state: 'DONE', createdAt: 0, completedAt: 6 * MIN }),
      makeTask('o_api', { runId: 'run_fx_old', title: 'Session API', state: 'FAILED', createdAt: 0, completedAt: 9 * MIN })
    ],
    agents: [],
    messages: [],
    events: [],
    savedAt: now - 25 * 60 * MIN
  }
  const live = { run: current.runs.run_fx, tasks: Object.values(current.tasks), agents: Object.values(current.agents), messages: [], events: [], savedAt: now }
  return { records: { run_fx: live, run_fx_old: older }, list: [live, older].map((r) => ({ id: r.run.id, objective: r.run.objective, state: r.run.state, startedAt: r.run.startedAt, endedAt: r.run.endedAt, taskCount: r.run.taskCount, savedAt: r.savedAt })) }
}

/** The live worker's conversation; `extra` replies are appended as the test "streams" output. */
export function fixtureConversation(extra: string[]) {
  const base = [
    { id: 'm1', role: 'user', ts: Date.now() - 10 * MIN, blocks: [{ type: 'text', text: 'Implement the session API for the login page.' }, { type: 'image', image: { ref: 'fx-paste|1', mediaType: 'image/png', bytes: 1200 } }] },
    { id: 'm2', role: 'assistant', ts: Date.now() - 9 * MIN, blocks: [{ type: 'text', text: 'Looking at the existing auth code first.' }, { type: 'tool-call', name: 'Grep', input: '{"pattern":"login"}' }] },
    { id: 'm3', role: 'user', ts: Date.now() - 9 * MIN, blocks: [{ type: 'tool-result', output: 'src/auth/login.ts:14 export function login()', isError: false, images: [{ ref: 'fx-shot|0|0', mediaType: 'image/png', bytes: FIXTURE_PNG.length * 0.75 }] }] },
    { id: 'm4', role: 'assistant', ts: Date.now() - 8 * MIN, blocks: [{ type: 'text', text: 'Found the login handler. Adding POST /session next.' }] }
  ]
  const more = extra.map((text, i) => ({ id: `x${i}`, role: 'assistant', ts: Date.now(), blocks: [{ type: 'text', text }] }))
  return { kind: 'conversation', source: 'claude transcript', provider: 'claude', messages: [...base, ...more], truncated: false, push: true }
}

/** `n` test sub-agents under one worker (ids continue from `offset`). */
export function fixtureSubagents(parentId: string, n: number, offset: number, now: number) {
  return Array.from({ length: n }, (_, i) =>
    makeAgent(`sub_fx_${offset + i}`, { role: 'subagent', agent: 'claude', parentId, runId: 'run_fx', title: `[Test fixture] Sub-agent ${offset + i}`, subagentType: 'general-purpose', live: true, state: 'working', lastSeenAt: now, startedAt: now, stateSince: now })
  )
}

/**
 * A busy day, for judging the layout at real size (FIXTURE_DENSE=1): the base run plus six older runs with
 * finished workers, standalone agents in four projects, subagents, messages and a long timeline.
 */
export function denseFixture(now: number): { state: FlowState; events: FlowEvent[] } {
  const state = fixtureState(now)
  const events: FlowEvent[] = []
  const log = (kind: FlowEventKind, entityId: string, ts: number, summary: string, runId: string | null = null) => events.push(makeEvent(`ev_${events.length}`, { seq: events.length + 1, ts, kind, entityId, summary, runId }))
  const accounts = [
    { accountId: 'fx', label: 'Test account', provider: 'claude', source: 'config' as const },
    { accountId: 'fx2', label: 'fixture-two@example.com', provider: 'codex', source: 'config' as const }
  ]
  const jobs = ['Review the billing API', 'Write migration tests', 'Fix flaky upload test', 'Refactor the session store', 'Update onboarding docs', 'Audit colour contrast', 'Add retry to webhooks', 'Trim the bundle']
  const objectives = ['Move billing to the new API', 'Ship the settings page', 'Clean up old feature flags', 'Upgrade the test runner', 'Rework search results', 'Accessibility pass']
  objectives.forEach((objective, r) => {
    const runId = `run_old_${r}`
    const start = now - (r + 2) * 90 * MIN
    const failedRun = r === 3
    state.runs[runId] = makeRun(runId, { objective: `[Test fixture] ${objective}`, state: failedRun ? 'failed' : 'completed', startedAt: start, endedAt: start + 70 * MIN, taskCount: 7 })
    state.agents[`lead:${runId}`] = makeAgent(`lead:${runId}`, { role: 'lead', agent: 'claude', title: '[Test fixture] Coordinator', runId, state: 'done', account: accounts[0], tokens: 40_000 + r * 9000, lastSeenAt: start + 70 * MIN })
    for (let i = 0; i < 7; i++) {
      const id = `old_${r}_${i}`
      const taskId = `t_${id}`
      const failed = i === 6 && r % 2 === 1
      const ended = start + (10 + i * 8) * MIN
      const codex = i % 3 === 2
      state.agents[id] = makeAgent(id, { role: 'worker', agent: codex ? 'codex' : 'claude', runId, taskId, dispatchId: `d_${id}`, parentId: `lead:${runId}`, title: jobs[(i + r) % jobs.length], model: codex ? 'gpt-5.5-codex' : i % 2 ? 'claude-opus-5-6' : 'claude-sonnet-5-6', branch: `fx/${taskId}`, projectId: `p_${['shop-web', 'shop-api', 'mobile-app', 'design-system'][r % 4]}`, worktreePath: `/fx/${['shop-web', 'shop-api', 'mobile-app', 'design-system'][r % 4]}`, account: accounts[codex ? 1 : 0], state: failed ? 'failed' : 'done', live: false, tokens: 20_000 * (i + 1), startedAt: start + i * 4 * MIN, endedAt: ended, lastSeenAt: ended })
      state.tasks[taskId] = makeTask(taskId, { runId, title: jobs[(i + r) % jobs.length], state: failed ? 'FAILED' : 'DONE', orcaStatus: failed ? 'failed' : 'completed', assigneeAgentId: id, createdAt: start, completedAt: ended })
      log('task.assigned', taskId, start + i * 4 * MIN, `${jobs[(i + r) % jobs.length]} assigned`, runId)
      log('agent.started', id, start + i * 4 * MIN + 1000, `${jobs[(i + r) % jobs.length]} started`, runId)
      for (let k = 0; k < 4; k++) log('agent.status_changed', id, start + (i * 4 + k + 1) * MIN, `${jobs[(i + r) % jobs.length]}: ${k % 2 ? 'waiting' : 'working'}`, runId)
      log(failed ? 'task.failed' : 'task.completed', taskId, ended, `${jobs[(i + r) % jobs.length]} ${failed ? 'failed' : 'completed'}`, runId)
      state.messages.push(makeMessage(`msg_${id}`, { runId, fromAgentId: id, toAgentId: `lead:${runId}`, type: failed ? 'escalation' : 'worker_done', subject: `${jobs[(i + r) % jobs.length]}: ${failed ? 'needs help' : 'done'}`, body: 'Checked the change, ran the tests, and listed the files that changed.', taskId, createdAt: ended }))
    }
  })
  const projects = ['shop-web', 'shop-api', 'mobile-app', 'design-system']
  projects.forEach((name, p) => {
    const path = `/fx/${name}`
    state.projects[`p_${name}`] = { id: `p_${name}`, name, path, kind: 'git', hostId: 'local', hidden: false }
    state.worktrees[`ws_${name}`] = { id: `ws_${name}`, name, path, branch: 'main', project: name, projectId: null, hostId: 'local', kind: 'worktree', status: null, terminalCount: 2, lastActivityAt: now, version: 1 }
    for (let i = 0; i < 5; i++) {
      const id = `solo_${p}_${i}`
      const live = i < 2
      const seen = now - (live ? 1 : i * 20) * MIN
      state.agents[id] = makeAgent(id, { role: 'agent', agent: i === 1 ? 'codex' : 'claude', title: i === 3 ? null : p === 3 && i === 0 ? THAI_TITLE : `${jobs[(i * 3 + p) % jobs.length]} in ${name}`, workspaceId: `ws_${name}`, worktreePath: path, projectId: `p_${name}`, branch: i ? `feature/${name}-${i}` : 'main', model: i === 1 ? 'gpt-5.5-codex' : 'claude-opus-5-6', account: accounts[i === 1 ? 1 : 0], state: live ? (i ? 'waiting' : 'working') : i === 4 ? 'idle' : 'done', live, tokens: 90_000 * (i + 1), startedAt: now - (i + 1) * 40 * MIN, stateSince: seen, endedAt: live ? null : seen, lastSeenAt: seen, terminalId: live ? `term_${id}` : null })
      // One agent with many finished subagents, as in real sessions.
      if (i === 0) for (let k = 0; k < (p === 0 ? 30 : 8); k++) {
        const sub = `sub_${id}_${k}`
        const working = k < 2
        state.agents[sub] = makeAgent(sub, { role: 'subagent', agent: 'claude', parentId: id, title: `${['Find callers', 'Check types', 'Read docs', 'Run tests'][k % 4]} ${k + 1}`, subagentType: k % 2 ? 'general-purpose' : 'Explore', spawnDepth: 1, state: working ? 'working' : 'done', live: working, startedAt: now - (k + 2) * 5 * MIN, stateSince: now - (k + 1) * 4 * MIN, endedAt: working ? null : now - (k + 1) * 4 * MIN, lastSeenAt: now - (working ? 0 : (k + 1) * 4) * MIN })
        log(working ? 'subagent.spawned' : 'subagent.completed', sub, now - (k + 1) * 4 * MIN, `Subagent ${k + 1} ${working ? 'started' : 'finished'}`)
      }
      log('agent.status_changed', id, seen, `${name}: ${live ? 'idle' : 'working'} → ${state.agents[id].state}`)
    }
  })
  return { state, events }
}

/**
 * One real day (FIXTURE_REAL=1), in the proportions measured on a person's own board: 59 agents, 42 of them
 * finished subagents, 29 of those under one parent, and one run with three workers.
 */
export function realFixture(now: number): { state: FlowState; events: FlowEvent[] } {
  const base = fixtureState(now)
  const state = { ...base, agents: {} as FlowState['agents'], tasks: { t_ui: base.tasks.t_ui, t_api: base.tasks.t_api, t_docs: base.tasks.t_docs } }
  const events: FlowEvent[] = []
  for (const id of ['lead:run_fx', 'w_done', 'w_live', 'w_block']) state.agents[id] = base.agents[id]
  state.agents.w_done = { ...state.agents.w_done, endedAt: now - 20 * MIN, stateSince: now - 20 * MIN, lastSeenAt: now - 20 * MIN }

  const projects = ['shop-web', 'shop-api', 'mobile-app']
  for (const name of projects) {
    state.projects[`p_${name}`] = { id: `p_${name}`, name, path: `/fx/${name}`, kind: 'git', hostId: 'local', hidden: false }
    state.worktrees[`ws_${name}`] = { id: `ws_${name}`, name, path: `/fx/${name}`, branch: 'main', project: name, projectId: null, hostId: 'local', kind: 'worktree', status: null, terminalCount: 2, lastActivityAt: now, version: 1 }
  }
  const solo = (id: string, title: string, project: number, live: boolean, agentState: 'working' | 'waiting' | 'done' | 'idle', minutes: number) => {
    const at = now - minutes * MIN
    state.agents[id] = makeAgent(id, { role: 'agent', agent: id === 's_upload' ? 'codex' : 'claude', title, workspaceId: `ws_${projects[project]}`, worktreePath: `/fx/${projects[project]}`, projectId: `p_${projects[project]}`, branch: 'main', model: id === 's_upload' ? 'gpt-5.5-codex' : 'claude-opus-5-6', effort: 'high', state: agentState, live, startedAt: now - 300 * MIN, stateSince: at, endedAt: live ? null : at, lastSeenAt: live ? now : at, terminalId: live ? `term_${id}` : null })
    events.push(makeEvent(`ev_${events.length}`, { seq: events.length + 1, ts: at, kind: 'agent.status_changed', entityId: id, summary: `${title}: ${agentState}` }))
  }
  solo('s_billing', '[Test fixture] Review the billing API', 0, true, 'working', 40)
  solo('s_upload', '[Test fixture] Fix flaky upload test', 0, true, 'waiting', 12)
  solo('s_thai', THAI_TITLE, 1, true, 'working', 18)
  solo('s_search', '[Test fixture] Rework search results', 2, true, 'working', 26)
  solo('s_contrast', '[Test fixture] Audit colour contrast', 2, false, 'done', 45)
  solo('s_docs', '[Test fixture] Update onboarding docs', 0, false, 'done', 62)
  solo('s_bundle', '[Test fixture] Trim the bundle', 0, false, 'idle', 95)
  solo('s_retry', '[Test fixture] Add retry to webhooks', 1, true, 'waiting', 7)

  const jobs = ['Find callers of refund()', 'Check types in billing/', 'Read the webhook docs', 'Run the billing tests', 'List feature flags in use', 'Compare tax rounding', 'Trace the invoice email', 'Look for unused exports']
  const sub = (parentId: string, k: number, live: boolean) => {
    const parent = state.agents[parentId]
    const id = `sub_${parentId}_${live ? 'live' : 'old'}_${k}`
    // Bunched near now, thinning out over about 18 hours.
    const at = now - (live ? 3 : 7 + Math.round(k * k * 1.4)) * MIN
    // Some just stop writing, with no final line, so nothing says how they ended (state "unknown").
    const outcome = live ? 'working' : k % 13 === 5 ? 'failed' : k % 9 === 7 ? 'unknown' : 'done'
    state.agents[id] = makeAgent(id, { role: 'subagent', agent: 'claude', parentId, runId: parent.runId, title: jobs[k % jobs.length], description: `${jobs[k % jobs.length]}${k >= jobs.length ? `, part ${Math.floor(k / jobs.length) + 1}` : ''}`, subagentType: k % 3 ? 'general-purpose' : 'Explore', spawnDepth: 1, model: 'claude-sonnet-5-6', worktreePath: parent.worktreePath, workspaceId: parent.workspaceId, projectId: parent.projectId, state: outcome, live, startedAt: at - 6 * MIN, stateSince: at, endedAt: outcome === 'done' || outcome === 'failed' ? at : null, lastSeenAt: live ? now : at })
    events.push(makeEvent(`ev_${events.length}`, { seq: events.length + 1, ts: at, kind: live ? 'subagent.spawned' : 'subagent.completed', entityId: id, summary: `Subagent ${jobs[k % jobs.length]} ${live ? 'started' : 'finished'}` }))
  }
  for (const [parentId, finished, live] of [['s_billing', 29, 2], ['s_thai', 5, 2], ['s_search', 4, 1], ['s_contrast', 2, 0], ['s_upload', 1, 0], ['w_live', 1, 0]] as const) {
    for (let k = 0; k < finished; k++) sub(parentId, k, false)
    for (let k = 0; k < live; k++) sub(parentId, k, true)
  }
  return { state, events }
}
