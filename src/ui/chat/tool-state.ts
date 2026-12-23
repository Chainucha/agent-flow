// What really happened to a tool call, from the facts in the transcript. A call without a result is
// never shown as finished: the agent moving on, or stopping, only means it is not worth a spinner.

export type ToolState = 'running' | 'done' | 'failed' | 'stopped' | 'pending' | 'no-result'

/** What the agent is doing now: working on its turn, alive but not working, or gone. */
export type AgentActivity = 'working' | 'paused' | 'ended'

/** Text Claude Code records as the "result" of a call that never ran to its end. */
const STOPPED = /^\[(Tool call (interrupted|not completed)|Request interrupted by user)/
/** Failed results always start like this; Orca's worker transcript does not always flag them. */
const FAILED = /^(Exit code:? [1-9]\d*\b|<tool_use_error>)/

export function resultState(output: string, isError: boolean): ToolState {
  if (STOPPED.test(output)) return 'stopped'
  return isError || FAILED.test(output) ? 'failed' : 'done'
}

/**
 * A call still without a result. `movedOn`: the agent has written a later reply. That alone does not
 * prove the call ended (parallel and slow calls can finish minutes after the next reply).
 */
export function openState(activity: AgentActivity, movedOn: boolean): ToolState {
  if (activity === 'ended') return 'no-result'
  return activity === 'working' && !movedOn ? 'running' : 'pending'
}

export const TOOL_STATE_LABEL: Partial<Record<ToolState, string>> = {
  failed: 'failed',
  stopped: 'stopped',
  pending: 'no result yet',
  'no-result': 'no result'
}
