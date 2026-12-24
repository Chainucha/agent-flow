// A failure that waits for the person: what went wrong, and what to do about it right under it.
import type { EntityAction } from '../../actions/entity-actions.ts'
import { useActionRunner } from '../../actions/use-action-runner.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Button } from '../../components/primitives.tsx'
import { FullText } from './FullText.tsx'

type Props = {
  title: string
  /** What the worker said, and the key to load all of it. */
  reason: { text: string; detailKey: string } | null
  /** Ways on, from `actionsFor`: the first one that can be used is the main one. */
  actions: EntityAction[]
  /** Undefined when there is no conversation to read. */
  onChat?: () => void
}

export function FailureCard({ title, reason, actions, onChat }: Props) {
  const runAction = useActionRunner()
  const usable = actions.filter((action) => !action.disabled)
  const blocked = usable.length ? null : actions.find((action) => action.reason)?.reason
  return (
    <section className="af-pending af-failure" aria-labelledby="af-failure-title">
      <header>
        <Icon name="block" size={14} />
        <b id="af-failure-title">{title}</b>
      </header>
      {reason ? <FullText key={reason.detailKey} preview={reason.text} detailKey={reason.detailKey} bare /> : <p className="af-pending-note">It gave no reason.{onChat ? ' The chat may show what happened.' : ''}</p>}
      <div className="af-pending-choices">
        {usable.map((action, i) => (
          <Button key={action.id} size="sm" variant={i ? undefined : 'primary'} icon={action.icon} onClick={() => runAction(action)}>
            {action.label}
          </Button>
        ))}
        {onChat ? <Button size="sm" icon="message" onClick={onChat}>Read the chat</Button> : null}
      </div>
      {blocked ? <div className="af-pending-note">{blocked}</div> : null}
    </section>
  )
}
