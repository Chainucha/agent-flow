// What the keyboard can do, and a way to turn the single keys off.
import { Dialog } from '../components/overlays.tsx'
import { Switch } from '../components/ui/Controls.tsx'
import { setSingleKeys, useSingleKeys } from '../state/shortcuts.ts'

const CTRL = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'

type Shortcut = { keys: string[]; does: string; single?: true }
const GROUPS: { title: string; shortcuts: Shortcut[] }[] = [
  {
    title: 'Anywhere',
    shortcuts: [
      { keys: ['n'], does: 'Go to the next thing that needs you', single: true },
      { keys: ['/'], does: 'Find an agent', single: true },
      { keys: ['?'], does: 'Show this list', single: true },
      { keys: ['Esc'], does: 'Close what is open' }
    ]
  },
  {
    title: 'On the board',
    shortcuts: [
      { keys: ['1'], does: 'Hierarchy: who started whom', single: true },
      { keys: ['2'], does: 'Workflow: how the tasks depend on each other', single: true },
      { keys: ['f'], does: 'Fit everything on the screen', single: true },
      { keys: ['l'], does: 'Arrange the cards again', single: true },
      { keys: ['↑', '↓', '←', '→'], does: 'Move from card to card' },
      { keys: ['Enter'], does: 'Open the card' },
      { keys: [CTRL, 'A'], does: 'Select every card' }
    ]
  },
  {
    title: 'When an agent asks something',
    shortcuts: [
      { keys: ['1', '2', '3'], does: 'Go to that answer', single: true },
      { keys: ['Enter'], does: 'Give the answer' }
    ]
  }
]

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const singleKeys = useSingleKeys()
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      {GROUPS.map(({ title, shortcuts }) => (
        <section key={title} className="af-keys">
          <h4>{title}</h4>
          <dl>
            {shortcuts.map(({ keys, does, single }) => (
              <div key={does} data-off={(single && !singleKeys) || undefined}>
                <dt>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dt>
                <dd>{does}{single && !singleKeys ? <span className="af-muted"> (off)</span> : null}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <Switch checked={singleKeys} onChange={setSingleKeys} label="Use shortcuts of a single key" />
      <div className="af-muted af-small">Turn this off if you control the computer by voice, or press keys by accident. Everything here can also be clicked. The browser dashboard and Orca each remember their own choice.</div>
    </Dialog>
  )
}
