// The list of shortcuts: from the toolbar's menu, and with `?`.
import { useCallback, useEffect } from 'react'
import { ShortcutsDialog } from '../lazy.tsx'
import { useApp } from './app-context.tsx'
import { keyboardTaken, shortcutKey } from './shortcuts.ts'

export function useOpenShortcutList(): () => void {
  const { openDialog } = useApp()
  return useCallback(() => openDialog((close) => <ShortcutsDialog onClose={close} />), [openDialog])
}

export function useShortcutListKey(): void {
  const { viewStore } = useApp()
  const open = useOpenShortcutList()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (shortcutKey(event, viewStore) !== '?' || keyboardTaken()) return
      event.preventDefault()
      open()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewStore, open])
}
