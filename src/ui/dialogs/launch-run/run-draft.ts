// What the "Start a run" form starts with, and what it still needs before the run can start.
import type { WorktreeRecord } from '../../../shared/model.ts'

const KEY = 'agent-flow:last-workspace'

/** The task typed into the toolbar's form. Closing the form by accident must not lose it; starting the run clears it. */
let typed = ''
export const typedTask = () => typed
export function keepTypedTask(text: string): void {
  typed = text
}

export function loadWorkspace(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function saveWorkspace(id: string): void {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // storage blocked: the next form suggests the most recent workspace
  }
}

/** The first of `wanted` that exists, else the most recent Git workspace: workers need one to get their own copies. */
export function suggestWorkspace(newestFirst: Pick<WorktreeRecord, 'id' | 'kind'>[], wanted: (string | null | undefined)[]): string {
  const known = wanted.find((id) => id && newestFirst.some((w) => w.id === id))
  return known ?? (newestFirst.find((w) => w.kind !== 'folder') ?? newestFirst[0])?.id ?? ''
}

export function stillNeeded(form: { prompt: string; primary: string; workspaceId: string }): string | null {
  if (!form.prompt.trim()) return 'Write what the team should do.'
  if (!form.primary) return 'Choose at least one agent.'
  return form.workspaceId ? null : 'Choose a workspace.'
}
