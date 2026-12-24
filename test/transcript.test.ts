import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeMessage, readWorkerOutput } from '../src/worker/commands/transcript.ts'
import { toMessage } from '../src/worker/commands/claude-transcript.ts'
import { FakeCli } from './helpers/fake-context.ts'

const msg = (id: string, blocks: unknown[], role = 'assistant') => ({ id, role, timestamp: 1, source: 'transcript', blocks })

describe('normalizeMessage', () => {
  it('keeps text, thinking, tool calls and results, redacting secrets', () => {
    const m = normalizeMessage(msg('m1', [
      { type: 'text', text: 'done, token=supersecretvalue' },
      { type: 'thinking', text: 'hmm' },
      { type: 'tool-call', name: 'shell', input: { command: 'ls' } },
      { type: 'tool-result', output: 'a\nb', isError: true },
      { type: 'image', data: '…' }
    ]))!
    assert.equal(m.blocks.length, 4)
    assert.deepEqual(m.blocks[0], { type: 'text', text: 'done, token=[redacted]' })
    assert.deepEqual(m.blocks[2], { type: 'tool-call', name: 'shell', input: '{"command":"ls"}' })
    assert.deepEqual(m.blocks[3], { type: 'tool-result', output: 'a\nb', isError: true })
  })

  it('hides a password in a command, also in JSON within it, and keeps the input valid JSON', () => {
    const commands = [`curl -d '{"password":"hunter22"}' x`, String.raw`curl -d "{\"password\": \"hunter22\"}" x`, 'mysql --password "hunter22" x', 'export API_KEY="hunter22 x"']
    for (const command of commands) {
      const input = { command, env: { password: 'hunter22' }, timeout: 5 }
      const blocks = [
        ...normalizeMessage(msg('m1', [{ type: 'tool-call', name: 'Bash', input }, { type: 'tool-call', name: 'Bash', input: JSON.stringify(input) }]))!.blocks,
        ...toMessage({ type: 'assistant', uuid: 'u', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input }] } })!.blocks
      ]
      assert.equal(blocks.length, 3)
      for (const block of blocks) {
        const shown = block.type === 'tool-call' ? block.input : ''
        assert.doesNotMatch(shown, /hunter22/)
        const parsed = JSON.parse(shown) as typeof input
        assert.deepEqual([parsed.command.split(' ')[0], parsed.env, parsed.timeout], [command.split(' ')[0], { password: '[redacted]' }, 5])
      }
    }
  })

  it('leaves tool input without a secret as it is', () => {
    const inputs = ['*** Begin Patch\n+x', '{"command": "ls",  "n": 1}', '42']
    const m = normalizeMessage(msg('m1', inputs.map((input) => ({ type: 'tool-call', name: 'x', input }))))!
    assert.deepEqual(m.blocks.map((b) => b.type === 'tool-call' && b.input), [inputs[0], '{"command":"ls","n":1}', '42'])
  })

  it('keeps the id that ties a result to its call', () => {
    const m = normalizeMessage(msg('m1', [{ type: 'tool-call', name: 'Bash', input: {}, callId: 'c1' }, { type: 'tool-result', output: 'x', callId: 'c1' }], 'tool'))!
    assert.deepEqual(m.blocks.map((b) => 'callId' in b && b.callId), ['c1', 'c1'])
  })

  it('drops messages with nothing to show', () => {
    assert.equal(normalizeMessage(msg('m2', [{ type: 'image' }])), null)
    assert.equal(normalizeMessage(null), null)
  })
})

describe('readWorkerOutput', () => {
  /** Orca's answer for a worker with `total` messages: at most 50 a page, and always a cursor. */
  const orca = (total: number, options: { archived?: boolean; fromStart?: boolean } = {}) =>
    new FakeCli({
      'orchestration worker-read': (args: string[]) => {
        const cursor = args.includes('--cursor') ? Number(args[args.indexOf('--cursor') + 1]) : null
        const from = cursor ?? (options.fromStart ? 0 : Math.max(0, total - 50))
        const to = Math.min(total, from + 50)
        const limited = options.fromStart || cursor !== null ? to < total : from > 0
        const messages = Array.from({ length: to - from }, (_, i) => msg(`m${from + i}`, [{ type: 'text', text: 'hi' }]))
        return { ok: true, result: { source: 'transcript', provider: 'claude', transcript: { messages, nextCursor: String(to), limited }, archived: options.archived, ...(limited ? { clipping: ['message_limit'] } : {}) } }
      }
    })
  const read = async (cli: FakeCli) => {
    const out = await readWorkerOutput(cli, 'ctx_1')
    assert.equal(out?.kind, 'conversation')
    return out?.kind === 'conversation' ? { ids: out.messages.map((m) => m.id), truncated: out.truncated } : null!
  }

  it('shows a running worker\'s newest messages with a single call to the CLI', async () => {
    const cli = orca(120)
    const { ids, truncated } = await read(cli)
    assert.deepEqual([ids.length, ids[0], ids.at(-1), truncated], [50, 'm70', 'm119', true])
    assert.equal(cli.callsTo('orchestration worker-read').length, 1)
  })

  it('says nothing was left out of a short conversation', async () => {
    assert.deepEqual(await read(orca(3)), { ids: ['m0', 'm1', 'm2'], truncated: false })
  })

  it('reads on to the newest messages of a saved copy that older Orca versions page from the start', async () => {
    const { ids, truncated } = await read(orca(120, { archived: true, fromStart: true }))
    assert.deepEqual([ids.length, ids[0], ids.at(-1), truncated], [120, 'm0', 'm119', false])
  })

  it('keeps the note that older messages exist when a saved copy starts with its newest page', async () => {
    const { ids, truncated } = await read(orca(120, { archived: true }))
    assert.deepEqual([ids.length, ids.at(-1), truncated], [50, 'm119', true])
  })

  it('hides a private key in terminal output', async () => {
    const rows = ['$ cat key', '-----BEGIN PRIVATE KEY-----', { text: 'MIIEvQIBADANBgkqhkiG' }, '-----END PRIVATE KEY-----', '$']
    const out = await readWorkerOutput(new FakeCli({ 'orchestration worker-read': { source: 'terminal', rows } }), 'ctx_1')
    assert.deepEqual(out?.kind === 'lines' && out.lines, ['$ cat key', '[redacted-private-key]', '$'])
  })

  it('falls back to labelled terminal lines when Orca has no transcript', async () => {
    const cli = new FakeCli({ 'orchestration worker-read': { source: 'terminal', rows: [{ text: '\u001b[31mred\u001b[0m' }, 'plain'] } })
    const out = await readWorkerOutput(cli, 'ctx_1')
    assert.deepEqual(out, { kind: 'lines', source: 'terminal', lines: ['red', 'plain'], truncated: false })
  })

  it('hides a secret that sits where a long line is cut', async () => {
    const line = 'x'.repeat(3980) + ' ghp_' + 'a'.repeat(36)
    const out = await readWorkerOutput(new FakeCli({ 'orchestration worker-read': { source: 'terminal', rows: [line] } }), 'ctx_1')
    assert.doesNotMatch(JSON.stringify(out), /ghp_a/)
  })

  it('returns null when the CLI fails', async () => {
    assert.equal(await readWorkerOutput(new FakeCli({}), 'ctx_1'), null)
  })
})
