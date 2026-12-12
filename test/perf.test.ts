import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { mark, percentile, resetPerf, RING_SIZE, samples, summary, timed } from '../src/ui/graph/perf.ts'

afterEach(resetPerf)

test('the ring keeps the last 50 samples per name, oldest first', () => {
  for (let i = 1; i <= RING_SIZE + 7; i++) mark('build', i)
  const kept = samples('build')
  assert.equal(kept.length, RING_SIZE)
  assert.equal(kept[0], 8, 'the first seven samples fell off')
  assert.equal(kept[kept.length - 1], RING_SIZE + 7)
  assert.deepEqual(samples('other'), [])
})

test('a partly filled ring returns only what was recorded', () => {
  mark('layout', 3)
  mark('layout', 1)
  assert.deepEqual(samples('layout'), [3, 1])
})

test('percentiles use nearest rank: p50 and p95 of 1..100 are 50 and 95', () => {
  const sorted = Array.from({ length: 100 }, (_, i) => i + 1)
  assert.equal(percentile(sorted, 50), 50)
  assert.equal(percentile(sorted, 95), 95)
  assert.equal(percentile(sorted, 100), 100)
  assert.equal(percentile([7], 95), 7)
  assert.equal(percentile([], 50), 0)
})

test('summary reports n (all time), p50, p95 and max per name over the retained window', () => {
  for (let i = 1; i <= 20; i++) mark('build', i)
  mark('layout', 200)
  const s = summary()
  assert.deepEqual(s.build, { n: 20, p50: 10, p95: 19, max: 20 })
  assert.deepEqual(s.layout, { n: 1, p50: 200, p95: 200, max: 200 })
  for (let i = 0; i < RING_SIZE; i++) mark('build', 0.004)
  assert.equal(summary().build.n, 70, 'n counts beyond the ring')
  assert.equal(summary().build.max, 0, 'rounded to 1/100 ms')
})

test('timed returns the result and records one sample, even when the call throws', () => {
  assert.equal(timed('build', () => 42), 42)
  assert.throws(() => timed('build', () => { throw new Error('boom') }), /boom/)
  assert.equal(samples('build').length, 2)
  assert.ok(samples('build').every((ms) => ms >= 0))
})
