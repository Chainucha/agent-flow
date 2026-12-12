// Cheap timings for the canvas hot paths (graph build, layout, paint). Each name keeps its last
// 50 samples in a ring buffer; the browser exposes them as window.__afPerf so the walkthrough can
// assert a budget instead of us guessing. Nothing here allocates on the hot path beyond one array slot.
export const RING_SIZE = 50

type Ring = { samples: number[]; next: number; count: number }

export type PerfSummary = Record<string, { n: number; p50: number; p95: number; max: number }>

const rings = new Map<string, Ring>()

export function mark(name: string, ms: number): void {
  let ring = rings.get(name)
  if (!ring) {
    ring = { samples: [], next: 0, count: 0 }
    rings.set(name, ring)
  }
  ring.samples[ring.next] = ms
  ring.next = (ring.next + 1) % RING_SIZE
  ring.count++
}

/** Times a synchronous call and records it under `name`. */
export function timed<T>(name: string, fn: () => T): T {
  const start = now()
  try {
    return fn()
  } finally {
    mark(name, now() - start)
  }
}

/** The retained samples, oldest first. */
export function samples(name: string): number[] {
  const ring = rings.get(name)
  if (!ring) return []
  if (ring.count < RING_SIZE) return ring.samples.slice(0, ring.count)
  return [...ring.samples.slice(ring.next), ...ring.samples.slice(0, ring.next)]
}

/** Nearest-rank percentile over the retained samples; `n` counts every sample ever recorded. */
export function summary(): PerfSummary {
  const out: PerfSummary = {}
  for (const [name, ring] of rings) {
    const sorted = samples(name).sort((a, b) => a - b)
    out[name] = { n: ring.count, p50: round(percentile(sorted, 50)), p95: round(percentile(sorted, 95)), max: round(sorted[sorted.length - 1] ?? 0) }
  }
  return out
}

export function percentile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0
  const rank = Math.ceil((p / 100) * sorted.length)
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]
}

export function resetPerf(): void {
  rings.clear()
}

export function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

const round = (v: number) => Math.round(v * 100) / 100

declare global {
  interface Window {
    __afPerf?: { samples: (name: string) => number[]; summary: () => PerfSummary }
  }
}

// Only in a browser window: the layout worker and node tests import this module too.
if (typeof window !== 'undefined') window.__afPerf = { samples, summary }
