// The toolbar's icon actions, shown as buttons or as entries of the More menu.
import { useAutoLayout } from '../../actions/use-auto-layout.ts'
import type { IconName } from '../../components/Icon.tsx'
import { LabelsDialog, ProjectsDialog } from '../../lazy.tsx'
import { useApp, useViewState } from '../../state/app-context.tsx'
import { useLayout } from '../../state/use-layout.ts'

export type ToolbarAction = { title: string; icon: IconName; onClick: () => void; pressed?: boolean; disabled?: boolean }

/** Opens the full board: the browser dashboard, offering to turn it on first when it is off. */
export function useOpenDashboard(): () => Promise<void> {
  const { client, runCommand, toast } = useApp()
  return async () => {
    const response = await runCommand('dashboard.info', {})
    let info = response?.ok ? (response.result as { enabled: boolean; url: string | null }) : null
    if (!info?.url) {
      const turnOn = await runCommand('dashboard.enable', { enabled: true }, {
        title: 'Turn on the browser dashboard?',
        message: 'Agent Flow will serve this live canvas on 127.0.0.1 (this computer only), protected by a secret token. Controls from the browser follow the “Allow controls from the browser dashboard” setting. You can turn it off under Agent Flow in Orca Settings.',
        label: 'Turn on'
      })
      info = turnOn?.ok ? (turnOn.result as { enabled: boolean; url: string | null }) : null
      if (!info?.url) {
        if (turnOn?.ok) toast('The dashboard could not start; see `orca plugin logs`.', 'failed')
        return
      }
    }
    if (client.transport.openExternal) await client.transport.openExternal(info.url)
  }
}

export function useToolbarActions(onFit?: () => void): ToolbarAction[] {
  const { viewStore, surface, openDialog } = useApp()
  const { panels, selectedId } = useViewState()
  const layout = useLayout()
  const openDashboard = useOpenDashboard()
  const autoLayout = useAutoLayout()

  const actions: ToolbarAction[] = [{ title: 'Auto-layout (l)', icon: 'layout', onClick: autoLayout }]
  if (onFit) actions.push({ title: 'Fit to view (f)', icon: 'fit', onClick: onFit })
  // The compact layout has one column, so there is no panel to toggle.
  if (layout !== 'compact') {
    actions.push({ title: 'Toggle timeline', icon: 'bottom', onClick: () => viewStore.setPanels({ bottom: !panels.bottom }), pressed: panels.bottom })
    // The Inspector is shown only for a selection, so without one there is nothing to toggle.
    actions.push({ title: selectedId ? 'Toggle inspector' : 'Inspector: select something to open it', icon: 'right', onClick: () => viewStore.setPanels({ right: !panels.right }), pressed: Boolean(selectedId) && panels.right, disabled: !selectedId })
  }
  actions.push({ title: 'Project boxes: names, colors and path rules', icon: 'folder', onClick: () => openDialog((close) => <ProjectsDialog onClose={close} />) })
  actions.push({ title: 'Team and role labels', icon: 'users', onClick: () => openDialog((close) => <LabelsDialog onClose={close} />) })
  // The panel shows this one as its own toolbar button.
  if (surface === 'canvas') actions.push({ title: 'Open full board in the browser', icon: 'external', onClick: () => void openDashboard() })
  return actions
}
