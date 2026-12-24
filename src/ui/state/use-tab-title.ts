// The browser tab, for someone who has the dashboard open behind other work.
import { useEffect } from 'react'
import { useLostSince } from '../components/ConnectionNotice.tsx'
import { useAttention } from '../panels/AttentionButton.tsx'

export function useTabTitle(): void {
  const waiting = useAttention().length
  const lost = useLostSince() !== null
  useEffect(() => {
    // The number first: a narrow tab shows only the start.
    document.title = lost ? 'Not connected · Agent Flow' : waiting ? `(${waiting}) Agent Flow` : 'Agent Flow'
    // A pinned tab shows only the icon.
    document.querySelector('link[rel=icon]')?.setAttribute('href', waiting && !lost ? 'icon-needs-you.svg' : 'icon.svg')
  }, [waiting, lost])
}
