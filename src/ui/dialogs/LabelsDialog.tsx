// Trial of shadcn/ui: the only dialog on its components so far. Tailwind reads this file for class names.
import { useId, useState } from 'react'
import { XIcon } from 'lucide-react'
import { Button } from '../components/shadcn/button.tsx'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/shadcn/dialog.tsx'
import { Input } from '../components/shadcn/input.tsx'
import { Label } from '../components/shadcn/label.tsx'
import { Textarea } from '../components/shadcn/textarea.tsx'
import { ScrollArea } from '../components/ui/ScrollArea.tsx'
import { useApp, useFlowView } from '../state/app-context.tsx'

/** What had focus when the dialog opened; for a menu entry, the button of its menu. */
function currentOpener(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null
  const menu = active?.closest('[role=menu]')
  return menu ? document.getElementById(menu.getAttribute('aria-labelledby') ?? '') : active
}

export function LabelsDialog({ onClose }: { onClose: () => void }) {
  const { runCommand } = useApp()
  const { state } = useFlowView()
  const id = useId()
  const [opener] = useState(currentOpener)
  const [teams, setTeams] = useState<Record<string, string>>(() => ({ ...state.labels.accountTeams }))
  const [roles, setRoles] = useState(() => Object.entries(state.labels.agentRoles).map(([k, v]) => `${k} = ${v}`).join('\n'))
  const accounts = Object.values(state.accounts)
  const submit = async () => {
    const agentRoles: Record<string, string> = {}
    for (const line of roles.split('\n')) {
      const [key, ...rest] = line.split('=')
      if (key?.trim() && rest.join('=').trim()) agentRoles[key.trim()] = rest.join('=').trim()
    }
    const accountTeams = Object.fromEntries(Object.entries(teams).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]))
    const response = await runCommand('labels.update', { accountTeams, agentRoles })
    if (response?.ok) onClose()
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[calc(100%-2rem)] flex-col rounded-xl bg-popover p-4 text-sm text-popover-foreground sm:max-w-xl"
        onOpenAutoFocus={(event) => {
          // Start in the first field, not on the close button, and without Radix selecting its text.
          event.preventDefault()
          ;(event.currentTarget as HTMLElement).querySelector<HTMLElement>('input, textarea')?.focus()
        }}
        onCloseAutoFocus={(event) => {
          // Radix only returns focus to a DialogTrigger, and this dialog has none.
          event.preventDefault()
          opener?.focus()
        }}
      >
        <DialogHeader className="text-left">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-base">Team and role labels</DialogTitle>
            {/* Not the built-in close button: its target is only 16px. */}
            <DialogClose asChild>
              <Button variant="ghost" size="icon-xs" aria-label="Close">
                <XIcon />
              </Button>
            </DialogClose>
          </div>
          <DialogDescription>Optional names shown on the graph. Accounts come from Orca’s account list; nothing is required for the graph to work.</DialogDescription>
        </DialogHeader>
        {/* Runs to the dialog's edges, so the scroller does not cut off a field's focus outline. */}
        <ScrollArea className="-mx-4 flex-auto p-0 text-popover-foreground">
          <div className="flex flex-col gap-4 px-4 pb-1">
            {accounts.length ? (
              accounts.map((account) => (
                <div key={account.id} className="flex flex-col gap-2">
                  <Label htmlFor={`${id}-${account.id}`} className="leading-snug wrap-anywhere">{`${account.provider} · ${account.email ?? account.id}${account.active ? ' (active)' : ''}`}</Label>
                  <Input id={`${id}-${account.id}`} className="h-8 text-sm" placeholder="Team name, e.g. Team A" value={teams[account.id] ?? ''} maxLength={60} onChange={(e) => setTeams({ ...teams, [account.id]: e.target.value })} />
                </div>
              ))
            ) : (
              <div className="text-muted-foreground">No managed accounts reported by Orca.</div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-roles`} className="leading-snug">Role labels: one per line, “model id, agent kind or worker name = label” (e.g. gpt-6.1-sol = Plan reviewer)</Label>
              <Textarea id={`${id}-roles`} className="min-h-20 font-mono text-sm" rows={4} value={roles} onChange={(e) => setRoles(e.target.value)} />
            </div>
          </div>
        </ScrollArea>
        <DialogFooter className="flex-row justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" onClick={submit}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
