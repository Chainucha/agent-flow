// Toolbar button that counts what needs the person (blocked agents, open decisions, recent
// failures) and jumps to each one: selects it, opens the inspector on it and centers its card.
import { forwardRef, useEffect, useMemo, type ComponentPropsWithoutRef } from 'react'
import { Icon, type IconName } from '../components/Icon.tsx'
import { isTypingTarget, timeAgo, useNow } from '../components/primitives.tsx'
import { Menu } from '../components/ui/Menu.tsx'
import { attentionItems, nextAttention, type AttentionItem, type AttentionKind } from '../graph/attention.ts'
import type { VisualStatus } from '../graph/types.ts'
import { useApp, useFlowView } from '../state/app-context.tsx'
import { requestFocus, showQuestion } from '../state/focus.ts'
import type { ViewStore } from '../state/view-store.ts'

export const ATTENTION_ICON: Record<AttentionKind, IconName> = { blocked: 'alert', gate: 'task', 'failed-task': 'block', 'failed-agent': 'block' }
export const ATTENTION_STATUS: Record<AttentionKind, VisualStatus> = { blocked: 'blocked', gate: 'review', 'failed-task': 'failed', 'failed-agent': 'failed' }

/** Everything that needs the person now, the most urgent first. */
export function useAttention(): AttentionItem[] {
  const { state, mode } = useFlowView()
  const now = useNow(true, 30_000)
  return useMemo(() => (mode === 'live' ? attentionItems(state, now) : []), [state, mode, now])
}

/** `n` opens the next thing that needs the person, from anywhere but a text field, a menu or a dialog. */
export function useNextKey(viewStore: ViewStore): void {
  const items = useAttention()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'n' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || isTypingTarget(event.target)) return
      if (document.querySelector('[role=dialog]:not(.af-star), [role=menu], [role=listbox]')) return
      const next = nextAttention(items, viewStore.get().selectedId)
      if (!next) return
      event.preventDefault()
      // A focused select would also jump to its first choice with an "n".
      event.stopPropagation()
      // The next "n" must not land in an answer.
      openAttention(viewStore, next, { toAnswer: false })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [items, viewStore])
}

export function openAttention(viewStore: ViewStore, item: AttentionItem, { toAnswer = true } = {}): void {
  // Failures are not "active": show everything so the card is on the canvas.
  if (item.kind === 'failed-task' || item.kind === 'failed-agent') viewStore.setFilters({ activeOnly: false })
  viewStore.set((s) => ({ selectedId: item.selectId, panels: { ...s.panels, right: true } }))
  requestFocus(item.selectId)
  showQuestion(toAnswer)
}

const AttentionTrigger = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'> & { count: number; urgent: boolean }>(function AttentionTrigger({ count, urgent, ...rest }, ref) {
  return (
    // The visible "need you" text is hidden on narrow toolbars; the accessible name always says it.
    <button ref={ref} type="button" aria-label={`${count} need${count > 1 ? '' : 's'} you`} className={`af-attention-btn ${urgent ? 'urgent' : ''}`} title={`${count} item${count > 1 ? 's' : ''} need${count > 1 ? '' : 's'} your attention`} {...rest}>
      <Icon name="alert" size={13} />
      <span>{count}</span>
      <span className="af-attention-label">need{count > 1 ? '' : 's'} you</span>
    </button>
  )
})

export function AttentionButton() {
  const { viewStore } = useApp()
  const items = useAttention()
  const now = useNow(true, 30_000)
  if (!items.length) return null
  const urgent = items.some((item) => item.kind === 'blocked' || item.kind === 'gate')
  return (
    <Menu
      wide
      label="Needs you"
      trigger={<AttentionTrigger count={items.length} urgent={urgent} />}
      items={items.slice(0, 30).map((item) => ({
        label: item.title,
        description: item.detail,
        meta: item.since ? timeAgo(item.since, now) : undefined,
        icon: ATTENTION_ICON[item.kind],
        status: ATTENTION_STATUS[item.kind],
        onSelect: () => openAttention(viewStore, item)
      }))}
    />
  )
}
