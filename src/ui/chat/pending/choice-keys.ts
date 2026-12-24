// The numbers a question card prints on its choices, as keys. A number only moves to its choice;
// Enter or Space on that button answers, so one stray key never does.
import type { PendingRequest } from '../../../shared/pending.ts'

/** Which choice a key names, or -1. Only a terminal's menu prints numbers. */
export function choiceForKey(key: string, pending: PendingRequest): number {
  return pending.target?.kind === 'terminal' ? pending.choices.findIndex((choice) => choice.key === key) : -1
}

/** The label without the terminal's own shortcut, like "(esc)": here Esc closes the agent and answers nothing. */
export function choiceLabel(label: string): string {
  return label.replace(/\s*\((?:esc|(?:shift|ctrl|alt)\+\w+|tab)\)$/i, '')
}
