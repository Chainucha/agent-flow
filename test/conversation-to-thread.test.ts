import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { toThread, type ConversationMessage } from '../src/ui/chat/conversation-to-thread.ts'

const msg = (id: string, role: string, blocks: ConversationMessage['blocks'], extra: Partial<ConversationMessage> = {}): ConversationMessage => ({ id, role, ts: 1, blocks, ...extra })

describe('toThread', () => {
  it('pairs tool results with the tool calls that asked for them, and merges assistant steps', () => {
    const thread = toThread([
      msg('u1', 'user', [{ type: 'text', text: 'take a screenshot' }]),
      msg('a1', 'assistant', [{ type: 'thinking', text: 'hmm' }, { type: 'tool-call', name: 'Screenshot', input: '{}' }], { model: 'claude-opus-5-5', effort: 'high' }),
      msg('u2', 'user', [{ type: 'tool-result', output: 'saved', isError: false, images: [{ ref: 'u2|0|1', mediaType: 'image/png', bytes: 1000 }] }]),
      msg('a2', 'assistant', [{ type: 'text', text: 'Here it is.' }], { model: 'claude-opus-5-5', effort: 'high' })
    ])
    assert.equal(thread.length, 2, 'one user bubble, one assistant turn')
    const [user, assistant] = thread
    assert.equal(user.role, 'user')
    assert.deepEqual(assistant.content.map((p) => p.type), ['reasoning', 'tool-call', 'data-image', 'text'])
    const call = assistant.content[1] as { result?: string; toolName: string }
    assert.equal(call.toolName, 'Screenshot')
    assert.equal(call.result, 'saved')
    assert.deepEqual(assistant.metadata.custom, { model: 'claude-opus-5-5', effort: 'high' })
  })

  it('keeps images people sent inside their own bubble', () => {
    const [user] = toThread([msg('u1', 'user', [{ type: 'text', text: 'look' }, { type: 'image', image: { ref: 'u1|1', mediaType: 'image/jpeg', bytes: 10 } }])])
    assert.deepEqual(user.content.map((p) => p.type), ['text', 'data-image'])
  })

  it('a result with no matching call still shows', () => {
    const thread = toThread([
      msg('a1', 'assistant', [{ type: 'text', text: 'working' }]),
      msg('u1', 'user', [{ type: 'tool-result', output: 'late output', isError: true }])
    ])
    const part = thread[0].content[1] as { result?: string; isError?: boolean }
    assert.equal(part.result, 'late output')
    assert.equal(part.isError, true)
  })
})

describe('toThread: user messages never carry tool parts', () => {
  it('a tool result before any assistant turn becomes text (assistant-ui refuses tool parts in user messages)', () => {
    const thread = toThread([
      msg('u0', 'user', [{ type: 'tool-result', output: 'earlier output', isError: false, images: [{ ref: 'u0|0|0', mediaType: 'image/png', bytes: 5 }] }]),
      msg('u1', 'user', [{ type: 'text', text: 'hi' }, { type: 'tool-result', output: 'x', isError: false }])
    ])
    for (const m of thread) if (m.role === 'user') for (const p of m.content) assert.ok(p.type === 'text' || p.type === 'data-image', `user part ${p.type}`)
    assert.ok(thread[0].content.some((p) => p.type === 'data-image'))
  })
})

type Call = { type: string; toolName: string; result?: string; isError?: boolean; artifact?: { state: string } }
const callsIn = (thread: ReturnType<typeof toThread>) => thread.flatMap((m) => m.content).filter((p) => p.type === 'tool-call') as Call[]
const use = (callId: string, name = callId) => ({ type: 'tool-call' as const, name, input: '{}', callId })
const res = (callId: string, output = `out ${callId}`, isError = false) => ({ type: 'tool-result' as const, output, isError, callId })

describe('toThread: tool states are facts', () => {
  it('parallel calls that finish out of order keep their own output', () => {
    const calls = callsIn(toThread([msg('a1', 'assistant', [use('A')]), msg('a2', 'assistant', [use('B')]), msg('u1', 'user', [res('B')]), msg('u2', 'user', [res('A')])], 'working'))
    assert.deepEqual(calls.map((c) => [c.toolName, c.result, c.artifact?.state]), [['A', 'out A', 'done'], ['B', 'out B', 'done']])
  })

  it('Orca workers: results arrive as role "tool" and leave no extra rows', () => {
    const thread = toThread([msg('a1', 'assistant', [use('A')]), msg('t1', 'tool', [res('A')]), msg('a2', 'assistant', [use('B')]), msg('t2', 'tool', [res('B')])], 'ended')
    assert.equal(thread.length, 1)
    assert.deepEqual(callsIn(thread).map((c) => [c.toolName, c.artifact?.state]), [['A', 'done'], ['B', 'done']])
  })

  it('a message between a call and its result does not lose the result', () => {
    const thread = toThread([msg('a1', 'assistant', [use('A')]), msg('u1', 'user', [{ type: 'text', text: 'also do this' }]), msg('u2', 'user', [res('A'), { type: 'text', text: 'note' }])], 'working')
    assert.deepEqual(callsIn(thread).map((c) => c.artifact?.state), ['done'])
    assert.deepEqual(thread.map((m) => m.role), ['assistant', 'user', 'user'])
    assert.ok(!JSON.stringify(thread.slice(1)).includes('out A'), 'the output is not repeated as a user message')
  })

  it('a later reply ends the spinner without claiming success, and a late result still lands', () => {
    const start = [msg('a1', 'assistant', [use('slow')]), msg('a2', 'assistant', [{ type: 'text', text: 'Meanwhile…' }, use('next')])]
    assert.deepEqual(callsIn(toThread(start, 'working')).map((c) => c.artifact?.state), ['pending', 'running'])
    assert.deepEqual(callsIn(toThread([...start, msg('u1', 'user', [res('slow')])], 'working')).map((c) => c.artifact?.state), ['done', 'running'])
  })

  it('without a result: running only while the agent works, "no result" once it is gone', () => {
    const states = (['working', 'paused', 'ended'] as const).map((activity) => callsIn(toThread([msg('a1', 'assistant', [use('A')])], activity))[0].artifact?.state)
    assert.deepEqual(states, ['running', 'pending', 'no-result'])
  })

  it('the real result of a resumed call replaces the "interrupted" note, in either order', () => {
    const note = '[Tool call interrupted: the session ended before this result was recorded]'
    for (const outputs of [[note, note, 'real'], ['real', note]]) {
      const calls = callsIn(toThread([msg('a1', 'assistant', [use('A')]), ...outputs.map((o, i) => msg(`u${i}`, 'user', [res('A', o, o === note)]))]))
      assert.deepEqual(calls.map((c) => [c.result, c.artifact?.state, c.isError]), [['real', 'done', false]])
    }
  })

  it('failed and stopped calls say so, also when the source does not flag them', () => {
    const outputs: [string, boolean][] = [['denied', true], ['Exit code 1\nboom', false], ['Exit code 0', false], ['[Tool call interrupted: the session ended]', true]]
    const thread = toThread(outputs.flatMap(([output, isError], i) => [msg(`a${i}`, 'assistant', [use(`c${i}`)]), msg(`t${i}`, 'tool', [res(`c${i}`, output, isError)])]))
    assert.deepEqual(callsIn(thread).map((c) => [c.artifact?.state, c.isError]), [['failed', true], ['failed', true], ['done', false], ['stopped', true]])
  })
})
