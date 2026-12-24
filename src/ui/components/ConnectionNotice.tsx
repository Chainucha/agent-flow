// Says that the board has stopped following Orca. Without it, old states look like live ones.
import { useEffect, useState } from 'react'
import { useFlowView } from '../state/app-context.tsx'
import { clock, holdClock } from './primitives.tsx'

/** A short break, such as a restart of the plugin's worker, is over before anyone needs to know. */
const BREAK_MS = 4000

/** When the board stopped following Orca, once that is worth telling; null while it follows. */
export function useLostSince(): number | null {
  const { lost: now, mode } = useFlowView()
  const lost = mode === 'live' ? now : null
  const [told, setTold] = useState<typeof lost>(null)
  useEffect(() => {
    if (!lost) return
    const timer = setTimeout(() => setTold(lost), lost.noticedAt + BREAK_MS - Date.now())
    return () => clearTimeout(timer)
  }, [lost])
  return lost && told === lost ? lost.since : null
}

export function ConnectionNotice() {
  const since = useLostSince()
  // Timers on the cards that go on counting would say that the agents are followed.
  useEffect(() => (since === null ? undefined : holdClock(since)), [since])
  if (since === null) return null
  return (
    <div className="af-banner af-lost" role="alert">
      <b>Not connected since {clock(since)}.</b> The board shows how things were then, and your agents may have moved on. It catches up by itself when Orca answers again.
    </div>
  )
}
