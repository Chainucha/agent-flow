// Says that the board has stopped following Orca. Without it, old states look like live ones.
import { useFlowView } from '../state/app-context.tsx'
import { clock, useNow } from './primitives.tsx'

/** A short break, such as a restart of the plugin's worker, is over before anyone needs to know. */
export const BREAK_MS = 4000

export function ConnectionNotice() {
  const { lostAt, mode } = useFlowView()
  const now = useNow(lostAt !== null)
  if (lostAt === null || mode === 'replay' || now - lostAt < BREAK_MS) return null
  return (
    <div className="af-banner af-lost" role="alert">
      <b>Not connected since {clock(lostAt)}.</b> The board shows how things were then, and your agents may have moved on. It catches up by itself when Orca answers again.
    </div>
  )
}
