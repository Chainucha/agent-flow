// Tells the worker this view is open and visible, so it keeps scanning at full speed.
// Hidden tabs and closed panels stop pinging, and the worker slows down by itself.
// In Orca's panel an unanswered ping is also the only sign that the worker is gone.
import { newRequestId } from '../../shared/commands.ts'
import type { Transport } from '../transport/types.ts'

export const VIEWER_PING_MS = 30_000
/** The worker answers a ping at once. One that hangs never does, and keeps the connection open. */
const ANSWER_MS = 10_000

export function startViewerPing(transport: Transport, onResult: (answered: boolean) => void): () => void {
  if (typeof document === 'undefined') return () => undefined
  const ping = () => {
    if (document.visibilityState !== 'visible') return
    const answer = transport.command({ requestId: newRequestId(), kind: 'viewer.ping', params: {} }).then((response) => response.ok)
    const tooLate = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ANSWER_MS))
    void Promise.race([answer, tooLate]).then(onResult)
  }
  const onVisibility = () => {
    if (document.visibilityState === 'visible') ping()
  }
  const timer = setInterval(ping, VIEWER_PING_MS)
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
