// Where to point the canvas camera. Fits everything when that stays readable; otherwise shows the
// cards that matter (working, blocked, failed) at a readable size, starting where the flow starts.
export type Rect = { x: number; y: number; width: number; height: number }
export type Viewport = { x: number; y: number; zoom: number }

/** Full size, so the smallest text on a card (12px) is still 12px on the screen. */
export const READABLE_ZOOM = 1
const MAX_ZOOM = 1.1
const PAD = 24

/**
 * The part of the graph to open on: the first card, plus every next one that still fits beside it at a
 * readable size. Framing all of them at once would start the view in the empty corner of a wide tree.
 */
export function readableCluster(cards: Rect[], size: { width: number; height: number }): Rect | null {
  let cluster: Rect | null = null
  for (const card of cards) {
    const grown: Rect = cluster ? union(cluster, card) : card
    if (!cluster || (grown.width * READABLE_ZOOM <= size.width - 2 * PAD && grown.height * READABLE_ZOOM <= size.height - 2 * PAD)) cluster = grown
  }
  return cluster
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
}

/**
 * Where to move the camera so that a card stays in view after the board got smaller: the shortest way, or null
 * when nothing needs to move. A card that was out of view before stays there: the person moved away from it.
 */
export function keepInView(card: Rect, camera: Viewport, before: { width: number; height: number }, after: { width: number; height: number }): Viewport | null {
  const left = card.x * camera.zoom + camera.x
  const top = card.y * camera.zoom + camera.y
  const width = card.width * camera.zoom
  const height = card.height * camera.zoom
  if (left >= before.width || top >= before.height || left + width <= 0 || top + height <= 0) return null
  // Past the right or bottom edge: back by that much, but never past the left or top one.
  const shift = (start: number, length: number, room: number) => Math.max(Math.min(0, room - PAD - start - length), Math.min(0, PAD - start))
  const dx = shift(left, width, after.width)
  const dy = shift(top, height, after.height)
  return dx || dy ? { x: camera.x + dx, y: camera.y + dy, zoom: camera.zoom } : null
}

export function planViewport(whole: Rect, focus: Rect | null, size: { width: number; height: number }): Viewport {
  const room = { width: Math.max(1, size.width - 2 * PAD), height: Math.max(1, size.height - 2 * PAD) }
  const fitZoom = (r: Rect) => Math.min(MAX_ZOOM, room.width / Math.max(1, r.width), room.height / Math.max(1, r.height))
  const wholeZoom = fitZoom(whole)
  const useFocus = wholeZoom < READABLE_ZOOM && focus
  const target = useFocus ? focus : whole
  const zoom = useFocus ? Math.max(READABLE_ZOOM, fitZoom(focus)) : Math.max(0.1, wholeZoom)
  // Center each axis that fits; otherwise start at the top / left edge.
  const axis = (start: number, length: number, available: number) => (length * zoom <= available ? PAD + (available - length * zoom) / 2 - start * zoom : PAD - start * zoom)
  return { x: axis(target.x, target.width, room.width), y: axis(target.y, target.height, room.height), zoom }
}
