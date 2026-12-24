import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { answerPending, readPending } from '../src/worker/pending/pending-request.ts'
import { answerChatPending, readChatPending } from '../src/worker/local-chat/chat-pending.ts'
import { parseScreenMenu } from '../src/worker/pending/screen-choices.ts'
import { openToolUses } from '../src/worker/pending/transcript-pending.ts'
import { makeContext } from './helpers/fake-context.ts'
import { makeAgent, tempDir } from './helpers/fixtures.ts'

const CLAUDE_SCREEN = [
  '⏺ Bash(npm test)',
  '╭──────────────────────────────────────────╮',
  '│ Bash command                             │',
  '│   npm test                               │',
  '│ Do you want to proceed?                  │',
  "│ ❯ 1. Yes                                 │",
  "│   2. Yes, and don't ask again for npm    │",
  '│   3. No, and tell Claude what to do (esc)│',
  '╰──────────────────────────────────────────╯',
  ''
]

test('reads the menu at the bottom of the screen', () => {
  const menu = parseScreenMenu(CLAUDE_SCREEN)!
  assert.equal(menu.question, 'Bash command npm test Do you want to proceed?')
  assert.deepEqual(menu.choices.map((c) => c.key + ' ' + c.label), ['1 Yes', "2 Yes, and don't ask again for npm", '3 No, and tell Claude what to do (esc)'])
  assert.equal(menu.context, 'Bash command\nnpm test\nDo you want to proceed?')
})

test('ignores an old list further up, plain numbered text, and single items', () => {
  assert.equal(parseScreenMenu([...CLAUDE_SCREEN.slice(0, 9), 'ok', 'a', 'b', 'c', 'd', 'e', 'f', 'g', '> ']), null)
  assert.equal(parseScreenMenu(['Steps:', '2. build', '3. test']), null)
  assert.equal(parseScreenMenu(['Continue?', '1. Yes']), null)
})

async function setup(lines: object[], screen: string[] | (() => string[]), agentExtra = {}) {
  const tmp = await tempDir()
  const path = join(tmp.dir, 's.jsonl')
  await writeFile(path, lines.map((l) => JSON.stringify(l)).join('\n') + '\n')
  const sent: unknown[] = []
  const fake = makeContext({
    host: {
      'terminal.read': () => ({ lines: typeof screen === 'function' ? screen() : screen, truncated: false }),
      'terminal.sendText': (params) => (sent.push(params), { accepted: true })
    }
  })
  const agent = makeAgent('a', { live: true, state: 'blocked', terminalId: 't1', agent: 'claude', ...agentExtra })
  const deps = { ctx: fake.ctx, transcriptPath: async () => path, sleep: async () => {} }
  return { tmp, path, sent, agent, deps }
}

// Claude writes every call on a line of its own, and each result as soon as it has it.
const toolUse = (name: string, input: object, id = 'tu_1', message = 'msg_1') => ({ type: 'assistant', message: { id: message, content: [{ type: 'text', text: 'checking' }, { type: 'tool_use', id, name, input }] } })
const toolResult = (id = 'tu_1') => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } })
const asks = (...lines: string[]) => ['────────────────────', ' Bash command', '', ...lines.map((line) => `   ${line}`), '', ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No', '', ' Esc to cancel']
const fingerprintOf = async (s: Awaited<ReturnType<typeof setup>>) => ((await readPending(s.deps, s.agent))!.target as { fingerprint: string }).fingerprint

test('a pending permission shows the command and the screen choices', async () => {
  const s = await setup([toolUse('Bash', { command: 'npm test' })], CLAUDE_SCREEN)
  try {
    assert.deepEqual(await openToolUses(s.path), [{ id: 'tu_1', name: 'Bash', input: { command: 'npm test' } }])
    const pending = (await readPending(s.deps, s.agent))!
    assert.equal(pending.kind, 'permission')
    assert.equal(pending.detail, 'Bash command\nnpm test')
    assert.deepEqual(pending.choices.map((c) => c.risky), [false, true, false])
    assert.deepEqual(pending.answer, { can: true })
    assert.equal(pending.target?.kind, 'terminal')
  } finally {
    await s.tmp.cleanup()
  }
})

test('a question shows its options; a chat session cannot be answered from here', async () => {
  const ask = toolUse('AskUserQuestion', { questions: [{ question: 'Which DB?', header: 'DB', options: [{ label: 'Postgres', description: 'Relational' }, { label: 'SQLite' }] }] })
  const s = await setup([ask], [], { terminalId: null, paneKey: 'structured-agent-session-x' })
  try {
    const pending = (await readPending(s.deps, s.agent))!
    assert.equal(pending.kind, 'question')
    assert.equal(pending.questions[0].options[0].description, 'Relational')
    assert.equal(pending.answer.can, false)
    assert.match((pending.answer as { why: string }).why, /Answer it in the chat in Orca/)
  } finally {
    await s.tmp.cleanup()
  }
})

test('nothing pending when the tool already has its result or the agent is working', async () => {
  const s = await setup([toolUse('Bash', { command: 'ls' }), toolResult()], [])
  try {
    assert.equal(await readPending(s.deps, s.agent), null)
    assert.equal(await readPending(s.deps, { ...s.agent, state: 'working' }), null)
  } finally {
    await s.tmp.cleanup()
  }
})

test('answering presses the key only on the same prompt, and asks first for “don’t ask again”', async () => {
  let screen = CLAUDE_SCREEN
  const s = await setup([toolUse('Bash', { command: 'npm test' })], () => screen)
  try {
    const fingerprint = await fingerprintOf(s)
    assert.match(fingerprint, /^[a-f0-9]{16}$/)
    const stale = await answerPending(s.deps, s.agent, '1', 'ffffffffffffffff', false)
    assert.equal(!stale.ok && stale.code, 'stale')
    const risky = await answerPending(s.deps, s.agent, '2', fingerprint, false)
    assert.equal(!risky.ok && risky.code, 'confirmation_required')
    assert.equal(s.sent.length, 0)
    const sendAndClear = s.deps.ctx.orca.host.call.bind(s.deps.ctx.orca.host)
    s.deps.ctx.orca.host.call = (async (method: string, params: unknown) => {
      const result = await sendAndClear(method as never, params as never)
      if (method === 'terminal.sendText') screen = ['⏺ Running…']
      return result
    }) as never
    const done = await answerPending(s.deps, s.agent, '1', fingerprint, false)
    assert.deepEqual(done, { ok: true, result: { answered: true, message: 'Answered: Yes' } })
    assert.deepEqual(s.sent, [{ terminalId: 't1', text: '1', enter: false }])
  } finally {
    await s.tmp.cleanup()
  }
})

test('several calls at once: the card shows the one the terminal asks about', async () => {
  let screen = asks('git push origin main', 'Publish the branch')
  const calls = [toolUse('Bash', { command: 'npm test' }, 'tu_1'), toolUse('Bash', { command: 'git push origin main' }, 'tu_2'), toolUse('Read', { file_path: '/repo/notes.md' }, 'tu_3')]
  const s = await setup([...calls, toolResult('tu_1')], () => screen)
  try {
    assert.deepEqual((await openToolUses(s.path)).map((tool) => tool.id), ['tu_2', 'tu_3'])
    assert.equal((await readPending(s.deps, s.agent))!.detail, 'Bash command\ngit push origin main\nPublish the branch')
    // A long command is wrapped by the terminal, inside a border.
    screen = ['╭────────────╮', '│ Read file  │', '│  /repo/no  │', '│ tes.md     │', '│ Proceed?   │', '│ ❯ 1. Yes   │', '│   2. No    │', '╰────────────╯']
    const read = (await readPending(s.deps, s.agent))!
    assert.equal(read.title, 'Wants to use Read')
    assert.equal(read.detail, 'Read file\n/repo/notes.md')
  } finally {
    await s.tmp.cleanup()
  }
})

test('a prompt the transcript does not explain shows what the terminal says', async () => {
  // A subagent asks in its parent's terminal; the parent only has its Agent call open.
  const s = await setup([toolUse('Agent', { description: 'Clean the build', prompt: 'Remove old files' })], asks('rm -rf dist', 'Delete the build'))
  try {
    const pending = (await readPending(s.deps, s.agent))!
    assert.equal(pending.kind, 'menu')
    assert.equal(pending.title, 'Do you want to proceed?')
    assert.equal(pending.detail, 'Bash command\nrm -rf dist\nDelete the build')
    assert.doesNotMatch(JSON.stringify(pending), /Clean the build/)
  } finally {
    await s.tmp.cleanup()
  }
})

test('an answer goes only to the command it was given for, though the next prompt has the same words', async () => {
  for (const known of [true, false]) {
    let screen = asks('npm test')
    const s = await setup(known ? [toolUse('Bash', { command: 'npm test' }, 'tu_1'), toolUse('Bash', { command: 'rm -rf dist' }, 'tu_2')] : [], () => screen)
    try {
      const forTheTest = await fingerprintOf(s)
      screen = asks('rm -rf dist')
      const answer = await answerPending(s.deps, s.agent, '1', forTheTest, false)
      assert.equal(!answer.ok && answer.code, 'stale')
      assert.equal(s.sent.length, 0)
      const next = await answerPending(s.deps, s.agent, '1', await fingerprintOf(s), false)
      assert.equal(next.ok, true)
    } finally {
      await s.tmp.cleanup()
    }
  }
})

test('a clock on the screen does not make the question another one', () => {
  const at = (seconds: number) => parseScreenMenu([`✻ Working… (${seconds}s · esc to interrupt)`, '', 'Run this?', '', '$ npm test', '', '❯ 1. Yes', '  2. No'])!
  assert.equal(at(3).context, at(4).context)
})

test('the card shows what the terminal asks, though an open call looks like it', async () => {
  const cd = 'cd "C:/work/a/long/path/that/both/commands/start/with/before/they/differ" && '
  const cases: { open: [string, object][]; asked: string[] }[] = [
    // Commands that start alike, in both orders.
    { open: [['Bash', { command: `${cd}npm run typecheck && npm test` }], ['Bash', { command: `${cd}git push --force` }]], asked: [`${cd}git push --force`] },
    { open: [['Bash', { command: `${cd}git push --force` }], ['Bash', { command: `${cd}npm run typecheck && npm test` }]], asked: [`${cd}git push --force`] },
    // A subagent's command that contains the parent's open one.
    { open: [['Bash', { command: 'npm test' }]], asked: ['rm -rf node_modules && npm test'] },
    { open: [['Agent', { description: 'Run the tests', prompt: 'x' }]], asked: ['rm -rf node_modules && npm test', 'Run the tests from a clean install'] },
    // Files with the same name.
    { open: [['Read', { file_path: 'C:\\r\\api\\index.ts' }], ['Read', { file_path: 'C:\\r\\web\\index.ts' }]], asked: ['web\\index.ts'] },
    // A line inside the command that looks like a border.
    { open: [], asked: ['rm -rf data', 'cat <<EOF', '─────────', 'hello', 'EOF'] }
  ]
  for (const { open, asked } of cases) {
    const s = await setup(open.map(([name, input], i) => toolUse(name, input, `tu_${i}`)), asks(...asked))
    try {
      const pending = (await readPending(s.deps, s.agent))!
      const shown = asked.filter((line) => !line.startsWith('───'))
      for (const line of shown) assert.ok(pending.detail!.split('\n').includes(line), `${line} is not in: ${pending.detail}`)
      assert.notEqual(pending.title, 'Wants to use Agent')
    } finally {
      await s.tmp.cleanup()
    }
  }
})

test('a secret that the terminal wraps is still hidden', async () => {
  const token = `ghp_${'a1B2c3D4'.repeat(5)}`
  const command = `git clone https://x:${token}@example.com/r.git`
  const s = await setup([toolUse('Bash', { command })], asks(command.slice(0, 30), command.slice(30)))
  try {
    const { detail } = (await readPending(s.deps, s.agent))!
    assert.match(detail!, /git clone/)
    assert.doesNotMatch(detail!.replace(/\s/g, ''), /a1B2c3D4/)
  } finally {
    await s.tmp.cleanup()
  }
})

const codex = (...command: string[]) => ['  Would you like to run the following command?', '', ...command.map((line) => (line ? `  ${line}` : '')), '', '› 1. Yes, proceed (y)', '  2. No (esc)']
const SCRIPT_END = ['', "print('b')", '', "print('c')", '', "print('done')", 'PY']

test('a prompt without a border is read from its first line, and only that one can be answered', async () => {
  let screen = codex("$ python - <<'PY'", "print('a')", ...SCRIPT_END)
  const s = await setup([], () => screen, { agent: 'codex' })
  try {
    const harmless = await fingerprintOf(s)
    screen = codex("$ python - <<'PY'", "import shutil; shutil.rmtree('data')", ...SCRIPT_END)
    const pending = (await readPending(s.deps, s.agent))!
    assert.match(pending.detail!, /rmtree/)
    assert.doesNotMatch(pending.detail!, /whole question/)
    const answer = await answerPending(s.deps, s.agent, '1', harmless, false)
    assert.equal(!answer.ok && answer.code, 'stale')
  } finally {
    await s.tmp.cleanup()
  }
})

test('what stands above the prompt neither hides it nor makes it another one', async () => {
  const banner = ['╭──────────────╮', '│ >_ Codex     │', '╰──────────────╯', '', ...Array.from({ length: 12 }, (_, i) => `• I looked at file ${i} and it seems to be fine as it is.`), '']
  for (const prompt of [codex('$ npm install'), ['  Run it?', '', '  $ npm install', '', '› 1. Yes', '  2. No']]) {
    let screen = [...banner, '• Running npm test', '', ...prompt]
    const s = await setup([], () => screen, { agent: 'codex' })
    try {
      const before = await fingerprintOf(s)
      assert.match(JSON.stringify(await readPending(s.deps, s.agent)), /npm install/)
      assert.doesNotMatch(JSON.stringify(await readPending(s.deps, s.agent)), />_ Codex/)
      screen = [...banner, '◦ Running npm test', '', ...prompt]
      assert.equal(await fingerprintOf(s), before)
    } finally {
      await s.tmp.cleanup()
    }
  }
})

test('a prompt whose start is not found says so, and a change in the hidden part makes it another one', async () => {
  let head = "print('a')"
  const s = await setup([], () => ['Starting', '', 'Run?', '', "$ python - <<'PY'", head, ...SCRIPT_END, '', '❯ 1. Yes', '  2. No'])
  try {
    const before = await fingerprintOf(s)
    assert.match((await readPending(s.deps, s.agent))!.detail!, /may not be the whole question/)
    head = "import shutil; shutil.rmtree('data')"
    assert.notEqual(await fingerprintOf(s), before)
  } finally {
    await s.tmp.cleanup()
  }
})

test('a question too long for the title is whole in the detail', async () => {
  const long = 'x'.repeat(150)
  const s = await setup([], ['Run a command', '', `$ echo ${long}`, `  ${long}`, '  && rm -rf ~/work', '', '❯ 1. Yes', '  2. No'])
  try {
    assert.match((await readPending(s.deps, s.agent))!.detail!, /rm -rf ~\/work/)
  } finally {
    await s.tmp.cleanup()
  }
})

function fakeChat(item: object | null) {
  const calls: { method: string; params: any }[] = []
  let waiting = item
  const rpc = (async (method: string, params: any) => {
    calls.push({ method, params })
    if (method === 'agentSession.history') return { page: { fence: 7, items: waiting ? [waiting] : [], actionablePromptIds: waiting ? [(waiting as any).itemId] : [] } }
    waiting = null
    return { status: 'accepted' }
  }) as never
  return { rpc, calls }
}

const QUESTION = { itemId: 'orca:p1', revision: 2, body: { kind: 'question', question: '2 grouped questions', options: [], questions: [
  { id: 'q1', question: 'DB?', multiSelect: false, options: [{ id: 'q1:choice-1', label: 'Postgres' }, { id: 'q1:choice-2', label: 'SQLite' }] },
  { id: 'q2', question: 'Checks?', multiSelect: true, options: [{ id: 'q2:choice-1', label: 'Tests' }, { id: 'q2:choice-2', label: 'Lint' }] }
] } }

test('a chat question is read with its option ids and answered like Orca does', async () => {
  const chat = fakeChat(QUESTION)
  const pending = (await readChatPending(chat.rpc, 's1'))!
  assert.deepEqual(pending.target, { kind: 'chat', itemId: 'orca:p1', revision: 2 })
  assert.equal(pending.questions[1].options[1].id, 'q2:choice-2')
  const incomplete = await answerChatPending(chat.rpc, 's1', 'orca:p1', 2, ['q1:choice-2'], false)
  assert.equal(!incomplete.ok && incomplete.code, 'invalid_params')
  const done = await answerChatPending(chat.rpc, 's1', 'orca:p1', 2, ['q1:choice-2', 'q2:choice-1', 'q2:choice-2'], false)
  assert.deepEqual(done, { ok: true, answered: true, message: 'Answered: SQLite, Tests, Lint' })
  const sent = chat.calls.find((c) => c.method === 'agentSession.respondToQuestion')!.params
  // Exactly what Orca's desktop chat sends for grouped questions.
  assert.equal(sent.optionId, 'question-group:[{"questionId":"q1","optionIds":["q1:choice-2"]},{"questionId":"q2","optionIds":["q2:choice-1","q2:choice-2"]}]')
  assert.equal(sent.answers, undefined)
  assert.equal(sent.envelope.expectedRuntimeFence, 7)
  // Orca checks the fingerprint of the operation name, as its own chat computes it.
  const { payloadFingerprint } = await import('../src/worker/local-chat/chat-send.ts')
  const { envelope, ...fields } = sent
  assert.equal(envelope.payloadFingerprint, payloadFingerprint('agentSession.respondTo:question', 's1', fields))
})

test('one single-choice question sends an option id; approvals confirm “always” first; stale answers are refused', async () => {
  const single = fakeChat({ itemId: 'orca:p2', revision: 1, body: { kind: 'question', question: 'Go?', freeTextQuestionId: 'q1', options: [{ id: 'q1:choice-1', label: 'Yes' }] } })
  await answerChatPending(single.rpc, 's1', 'orca:p2', 1, ['q1:choice-1'], false)
  assert.equal(single.calls.find((c) => c.method === 'agentSession.respondToQuestion')!.params.optionId, 'q1:choice-1')
  const refused = fakeChat({ itemId: 'orca:p3', revision: 1, body: { kind: 'question', question: 'Go?', options: [{ id: 'q1:choice-1', label: 'Yes' }] } })
  ;(refused as any).rpc = (async (method: string) => (method === 'agentSession.history' ? { page: { fence: 1, items: [{ itemId: 'orca:p3', revision: 1, body: { kind: 'question', question: 'Go?', options: [{ id: 'q1:choice-1', label: 'Yes' }] } }], actionablePromptIds: ['orca:p3'] } } : { ok: false, refusal: { code: 'agent_session_operation_conflict', message: 'The payload does not match the fingerprint' } })) as never
  const notTaken = await answerChatPending((refused as any).rpc, 's1', 'orca:p3', 1, ['q1:choice-1'], false)
  assert.equal(!notTaken.ok && notTaken.code, 'agent_session_operation_conflict', 'a refusal is never reported as answered')
  const approval = fakeChat({ itemId: 'orca:a1', revision: 3, body: { kind: 'approval', title: 'Run npm test?', detail: 'npm test', options: [{ id: 'allow', label: 'Allow once' }, { id: 'always', label: 'Always allow' }] } })
  const pending = (await readChatPending(approval.rpc, 's1'))!
  assert.deepEqual(pending.choices.map((c) => [c.key, c.risky]), [['allow', false], ['always', true]])
  const risky = await answerChatPending(approval.rpc, 's1', 'orca:a1', 3, ['always'], false)
  assert.equal(!risky.ok && risky.code, 'confirmation_required')
  const stale = await answerChatPending(approval.rpc, 's1', 'orca:a1', 2, ['allow'], false)
  assert.equal(!stale.ok && stale.code, 'stale')
  const ok = await answerChatPending(approval.rpc, 's1', 'orca:a1', 3, ['allow'], false)
  assert.equal(ok.ok, true)
  assert.equal(approval.calls.find((c) => c.method === 'agentSession.respondToApproval')!.params.optionId, 'allow')
})

test('account addresses are masked for views', async () => {
  const { maskEmail } = await import('../src/shared/mask-email.ts')
  assert.equal(maskEmail('aiservice.kshrd213@kshrd.app'), 'ais*****@k****.a**')
  assert.equal(maskEmail('al@x.io'), 'al*****@x**.i**')
  assert.equal(maskEmail('not-an-email'), 'not-an-email')
})
