// What just happened, for a few seconds. The app shows them over the board, and the chat of a narrow
// window over its messages, so they never lie on a button (see .af-toasts in app.css).
import { useToasts } from '../state/app-context.tsx'
import { Icon } from './Icon.tsx'
import { Button } from './primitives.tsx'

export function Toasts() {
  const { toasts, dismiss } = useToasts()
  return (
    <div className="af-toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className="af-toast" data-status={toast.tone === 'running' ? 'running' : toast.tone} role="status">
          <div style={{ display: 'flex', gap: 8, alignItems: 'start' }}>
            <span style={{ flex: 1 }}>{toast.text}</span>
            {toast.action ? (
              <Button
                size="sm"
                onClick={() => {
                  toast.action!.run()
                  dismiss(toast.id)
                }}
              >
                {toast.action.label}
              </Button>
            ) : null}
            <button className="af-btn ghost icon sm" aria-label="Dismiss" onClick={() => dismiss(toast.id)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
