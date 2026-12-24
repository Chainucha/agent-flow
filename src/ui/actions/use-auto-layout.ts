// Auto-layout, from its key and from the toolbar: it drops the positions a person gave their cards, so it offers them back.
import { useCallback } from 'react'
import { useApp } from '../state/app-context.tsx'

export function useAutoLayout(): () => void {
  const { viewStore, toast } = useApp()
  return useCallback(() => {
    const undo = viewStore.resetLayout()
    if (undo) toast('Auto-layout replaced your card positions.', 'done', { label: 'Undo', run: undo })
  }, [viewStore, toast])
}
