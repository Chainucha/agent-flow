// Opens the "Start a run" dialog; off, with the reason, when a run cannot be started.
import { Button } from '../../components/primitives.tsx'
import { useLaunchBlocked } from '../../dialogs/launch-run/use-launch-blocked.ts'
import { LaunchRunDialog } from '../../lazy.tsx'
import { useApp } from '../../state/app-context.tsx'

export function StartRunButton({ iconOnly }: { iconOnly?: boolean }) {
  const { openDialog } = useApp()
  const blocked = useLaunchBlocked()
  return (
    <Button size="sm" variant="primary" icon="play" iconOnly={iconOnly} disabled={Boolean(blocked)} title={blocked ?? 'Start a run with several agents'} aria-label="Start a run" onClick={() => openDialog((close) => <LaunchRunDialog onClose={close} />)}>
      Start a run
    </Button>
  )
}
