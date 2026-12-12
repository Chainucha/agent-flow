import assert from 'node:assert/strict'
import { test } from 'node:test'
import { animatedEdgeCount, MAX_PARTICLE_EDGES, MIN_PARTICLE_ZOOM, particlesAllowed } from '../src/ui/edges/particle-budget.ts'

test('particles show for a modest number of live edges at a readable zoom', () => {
  assert.equal(particlesAllowed(1, 1), true)
  assert.equal(particlesAllowed(MAX_PARTICLE_EDGES, MIN_PARTICLE_ZOOM), true)
})

test('no particles once more than 60 edges animate, or when zoomed out below 0.5', () => {
  assert.equal(particlesAllowed(MAX_PARTICLE_EDGES + 1, 1), false, 'a subagent burst turns the dots off')
  assert.equal(particlesAllowed(3, 0.49), false, 'zoomed out: dots would be sub-pixel')
})

test('the store selector counts only edges with verified activity', () => {
  const edges = [{ id: 'a', data: { active: true } }, { id: 'b', data: { active: false } }, { id: 'c' }, { id: 'd', data: { active: true } }]
  assert.equal(animatedEdgeCount({ edges } as never), 2)
})
