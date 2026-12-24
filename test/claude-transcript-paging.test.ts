import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { appendFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { clearTranscriptCache, readClaudeTranscript } from '../src/worker/commands/claude-transcript.ts'
import { tempDir } from './helpers/fixtures.ts'

describe('readClaudeTranscript paging', () => {
  it('returns the newest 160, then the batch before a given message, then nothing more', async () => {
    const { dir, cleanup } = await tempDir()
    try {
      const path = join(dir, 's.jsonl')
      const lines = Array.from({ length: 400 }, (_, i) => JSON.stringify({ type: i % 2 ? 'assistant' : 'user', uuid: `m${i}`, timestamp: new Date(1795330000000 + i * 1000).toISOString(), message: { role: i % 2 ? 'assistant' : 'user', content: `message ${i}` } }))
      await writeFile(path, lines.join('\n') + '\n')
      const newest = await readClaudeTranscript(path)
      assert.equal(newest?.kind, 'conversation')
      const n = newest?.kind === 'conversation' ? newest.messages : []
      assert.equal(n.length, 160)
      assert.equal(n[0].id, 'm240')
      assert.equal(newest?.kind === 'conversation' && newest.truncated, true)

      const page2 = await readClaudeTranscript(path, { beforeId: 'm240' })
      const p2 = page2?.kind === 'conversation' ? page2.messages : []
      assert.deepEqual([p2[0].id, p2[p2.length - 1].id, p2.length], ['m80', 'm239', 160])

      const page3 = await readClaudeTranscript(path, { beforeId: 'm80' })
      const p3 = page3?.kind === 'conversation' ? page3.messages : []
      assert.deepEqual([p3[0].id, p3.length, page3?.kind === 'conversation' && page3.truncated], ['m0', 80, false])

      const none = await readClaudeTranscript(path, { beforeId: 'm0' })
      assert.equal(none?.kind === 'conversation' && none.messages.length, 0)
    } finally {
      await cleanup()
    }
  })

  const line = (id: string, text: string) => JSON.stringify({ type: 'assistant', uuid: id, message: { role: 'assistant', content: [{ type: 'text', text }] } }) + '\n'
  const many = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => line(`${prefix}${i}`, `${prefix} ${i}`)).join('')
  const page = async (path: string, beforeId?: string) => {
    const out = await readClaudeTranscript(path, { beforeId })
    return out?.kind === 'conversation' ? { ids: out.messages.map((m) => m.id), texts: out.messages.flatMap((m) => m.blocks.map((b) => (b.type === 'text' ? b.text : ''))), truncated: out.truncated } : null
  }

  it('gives the same earlier page when the worker has forgotten the file, and while the agent keeps writing', async () => {
    const { dir, cleanup } = await tempDir()
    try {
      const path = join(dir, 's.jsonl')
      await writeFile(path, many('m', 400))
      const newest = await page(path)
      const earlier = await page(path, newest!.ids[0])
      assert.deepEqual([earlier!.ids[0], earlier!.ids.at(-1), earlier!.ids.length], ['m80', 'm239', 160])
      clearTranscriptCache()
      assert.deepEqual(await page(path, newest!.ids[0]), earlier)
      await appendFile(path, many('n', 30))
      assert.deepEqual(await page(path, newest!.ids[0]), earlier)
      // A view can hold fewer messages than were read (the answer was cut to fit): any of them works.
      assert.deepEqual((await page(path, 'm300'))!.ids.at(-1), 'm299')
    } finally {
      await cleanup()
    }
  })

  it('does not trust remembered positions once the file was replaced', async () => {
    clearTranscriptCache()
    const { dir, cleanup } = await tempDir()
    try {
      const path = join(dir, 's.jsonl')
      await writeFile(path, many('a long first version of message ', 200))
      await page(path)
      await writeFile(path, many('m', 170))
      assert.deepEqual((await page(path, 'm20'))!.ids, Array.from({ length: 20 }, (_, i) => `m${i}`))
      assert.deepEqual((await page(path, 'a long first version of message 100'))!.ids, [])
    } finally {
      await cleanup()
    }
  })

  it('reads entries of several megabytes whole, with every character intact and secrets hidden', async () => {
    clearTranscriptCache()
    const { dir, cleanup } = await tempDir()
    try {
      const path = join(dir, 's.jsonl')
      const picture = JSON.stringify({ type: 'user', uuid: 'big', message: { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(2_500_000) } }, { type: 'text', text: 'ภาพหน้าจอ' }] } }) + '\n'
      // 3-byte characters across the whole file, so any place where reading stops falls inside one.
      const thai = Array.from({ length: 60 }, (_, i) => line(`t${i}`, 'ก'.repeat(3999 - (i % 3)))).join('')
      await writeFile(path, line('old', 'token=supersecretvalue') + many('m', 158) + picture + many('n', 100) + thai)
      const newest = await page(path)
      assert.equal(newest!.ids.length, 160)
      assert.ok(newest!.texts.slice(-60).every((text) => /^ก+$/.test(text)))
      const earlier = await page(path, newest!.ids[0])
      assert.deepEqual([earlier!.ids[0], earlier!.ids.at(-1), earlier!.texts[0], earlier!.truncated], ['old', 'big', 'token=[redacted]', false])
      assert.equal(earlier!.texts.at(-1), 'ภาพหน้าจอ')
    } finally {
      await cleanup()
    }
  })

  it('reaches the start of a very long conversation page by page', async () => {
    clearTranscriptCache()
    const { dir, cleanup } = await tempDir()
    try {
      const path = join(dir, 's.jsonl')
      const other = JSON.stringify({ type: 'attachment', data: 'x'.repeat(25 * 1024 * 1024) }) + '\n'
      await writeFile(path, many('a', 10) + other + many('b', 160) + other + many('c', 160))
      const first = await page(path)
      const second = await page(path, first!.ids[0])
      const third = await page(path, second!.ids[0])
      assert.deepEqual([first!.ids[0], second!.ids[0], third!.ids[0], third!.ids.length], ['c0', 'b0', 'a0', 10])
      assert.deepEqual([first!.truncated, second!.truncated, third!.truncated], [true, true, false])
    } finally {
      await cleanup()
    }
  })
})
