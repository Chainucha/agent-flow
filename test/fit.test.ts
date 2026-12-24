import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { keepInView, planViewport, READABLE_ZOOM, readableCluster } from '../src/ui/graph/fit.ts'

describe('planViewport', () => {
  it('fits and centers everything when that stays readable', () => {
    const vp = planViewport({ x: 0, y: 0, width: 500, height: 300 }, null, { width: 1048, height: 648 })
    assert.equal(vp.zoom, 1.1)
    assert.equal(vp.x, 24 + (1000 - 550) / 2)
  })

  it('zooms to the busy cards at a readable size when everything would be tiny', () => {
    const whole = { x: 0, y: 0, width: 1200, height: 2400 }
    const focus = { x: 100, y: 200, width: 900, height: 2000 }
    const vp = planViewport(whole, focus, { width: 600, height: 800 })
    assert.equal(vp.zoom, READABLE_ZOOM)
    // Too wide and too tall for the panel: start at the top-left of the busy cards.
    assert.equal(vp.x, 24 - 100 * READABLE_ZOOM)
    assert.equal(vp.y, 24 - 200 * READABLE_ZOOM)
  })

  it('without busy cards keeps the whole-graph fit even if small', () => {
    const vp = planViewport({ x: 0, y: 0, width: 4000, height: 4000 }, null, { width: 448, height: 448 })
    assert.equal(vp.zoom, 0.1)
  })
})

describe('readableCluster', () => {
  const card = (x: number, y: number) => ({ x, y, width: 300, height: 168 })

  it('keeps the cards that fit beside the first one and skips the ones that do not', () => {
    const near = card(0, 200)
    const farAway = card(0, 5000)
    const beside = card(350, 200)
    assert.deepEqual(readableCluster([card(0, 0), farAway, near, beside], { width: 760, height: 590 }), { x: 0, y: 0, width: 650, height: 368 })
  })

  it('still shows the first card when even that is wider than the panel', () => {
    assert.deepEqual(readableCluster([card(40, 60), card(400, 60)], { width: 200, height: 400 }), card(40, 60))
  })

  it('has nothing to show without cards', () => {
    assert.equal(readableCluster([], { width: 760, height: 590 }), null)
  })
})

describe('keepInView', () => {
  const card = (x: number, y: number) => ({ x, y, width: 300, height: 168 })
  const camera = { x: 0, y: 0, zoom: 1 }
  const wide = { width: 1140, height: 790 }
  const narrow = { width: 760, height: 790 }

  it('leaves the board alone when the card still shows', () => {
    assert.equal(keepInView(card(300, 100), camera, wide, narrow), null)
  })

  it('moves just enough to bring back a card the Inspector would hide', () => {
    assert.deepEqual(keepInView(card(700, 100), camera, wide, narrow), { x: 760 - 24 - 1000, y: 0, zoom: 1 })
  })

  it('shows the start of a card that is wider than the room left', () => {
    assert.deepEqual(keepInView({ x: 500, y: 0, width: 900, height: 168 }, camera, wide, narrow), { x: 24 - 500, y: 0, zoom: 1 })
  })

  it('does not pull back a card the person moved away from', () => {
    assert.equal(keepInView(card(3000, 100), camera, wide, narrow), null)
  })
})
