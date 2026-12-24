// A decision that waits for the person: the question, and the answer right under it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { GateRecord } from '../../../shared/model.ts'
import type { EntityAction } from '../../actions/entity-actions.ts'
import { Icon } from '../../components/Icon.tsx'
import { Button, Field } from '../../components/primitives.tsx'
import { useApp } from '../../state/app-context.tsx'

/** Answers being written, by decision: the card leaves the page when another tab or card is opened. */
const drafts = new Map<string, string>()
/** Answers on their way: Orca takes a moment to report them. */
const underway = new Map<string, string>()

/** `action`: how to answer it, from `actionsFor`; undefined when its task is not known. */
export function DecisionCard({ gate, action }: { gate: GateRecord; action: EntityAction | undefined }) {
  const { runCommand } = useApp()
  const [text, setText] = useState(drafts.get(gate.id) ?? '')
  const [sent, setSent] = useState<string | null>(underway.get(gate.id) ?? null)
  const card = useRef<HTMLElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const open = gate.status === 'pending'
  const answer = open ? sent : gate.resolution
  const waits = open && sent === null
  const canAnswer = waits && action !== undefined && !action.disabled

  // The form leaves with the answer, given here or somewhere else: the keyboard stays on the decision.
  const could = useRef(canAnswer)
  useLayoutEffect(() => {
    if (could.current && !canAnswer && document.activeElement === document.body) card.current?.focus()
    could.current = canAnswer
  }, [canAnswer])

  useEffect(() => {
    if (!open) underway.delete(gate.id)
  }, [open, gate.id])

  // A kept answer goes on where it stopped.
  useLayoutEffect(() => {
    const end = field.current?.value.length ?? 0
    field.current?.setSelectionRange(end, end)
  }, [])

  const send = async () => {
    const response = await runCommand('gate.resolve', { ...action!.params, resolution: text })
    // Otherwise the text stays: Orca said no, or the coordinator has to run the command first.
    if (!response?.ok) return
    drafts.delete(gate.id)
    underway.set(gate.id, text)
    setSent(text)
  }
  const note = waits
    ? (action ? action.reason : 'Agent Flow cannot answer this one, because it does not know which task it belongs to. Answer it in the run’s coordinator.')
    : open ? 'Sent. It leaves “Needs you” when Orca has it.' : answer === null ? 'Closed without an answer.' : null

  return (
    <section ref={card} tabIndex={-1} className="af-pending af-decision" data-settled={!waits || undefined} aria-labelledby="af-decision-title af-decision-question" aria-describedby="af-decision-note">
      <header>
        <Icon name={waits ? 'alert' : 'check'} size={14} />
        <b id="af-decision-title">{waits ? 'Decision needed' : answer === null ? 'Decision closed' : 'Decision answered'}</b>
        {waits ? <span className="af-pending-tag">Needs your answer</span> : null}
      </header>
      <p id="af-decision-question">{gate.question ?? 'Orca did not report the question.'}</p>
      {answer === null ? null : <p><span className="af-muted">Answer:</span> {answer}</p>}
      {canAnswer ? (
        <>
          <Field label="Your answer">
            <textarea
              ref={field}
              className="af-textarea"
              rows={3}
              maxLength={4000}
              value={text}
              aria-describedby="af-decision-question"
              onChange={(e) => {
                setText(e.target.value)
                drafts.set(gate.id, e.target.value)
              }}
              // The field took the keyboard by itself, so Esc leads out of it; a second one closes as elsewhere.
              onKeyDown={(e) => e.key === 'Escape' && card.current?.focus()}
            />
          </Field>
          <div className="af-pending-choices">
            <Button size="sm" variant="primary" icon="send" disabled={!text.trim()} onClick={() => void send()}>
              Send answer
            </Button>
          </div>
        </>
      ) : null}
      {note ? (
        <div className="af-pending-note" id="af-decision-note">
          {note}
        </div>
      ) : null}
    </section>
  )
}
