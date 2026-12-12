// Particle budget for animated edges. The glow and status colour always show; the moving dots are
// pure decoration, so they go first when the canvas is busy (many live edges) or zoomed out enough
// that a 3 px dot is sub-pixel noise. prefers-reduced-motion is handled upstream (MotionContext).
import type { ReactFlowState } from '@xyflow/react'

/** More animated edges than this and no edge gets particles: 60 × 3 dots is the most the SVG animates smoothly. */
export const MAX_PARTICLE_EDGES = 60
/** Below this zoom the dots are smaller than a pixel. */
export const MIN_PARTICLE_ZOOM = 0.5

export function particlesAllowed(animatedEdges: number, zoom: number): boolean {
  return animatedEdges <= MAX_PARTICLE_EDGES && zoom >= MIN_PARTICLE_ZOOM
}

/** React Flow store selectors: shared by every edge so the store compares one number per edge. */
export const zoomOf = (s: ReactFlowState): number => s.transform[2]
export const animatedEdgeCount = (s: ReactFlowState): number => {
  let n = 0
  for (const e of s.edges) if (e.data?.active) n++
  return n
}
